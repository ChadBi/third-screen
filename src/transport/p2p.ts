import type { SpaceEvent } from '../core/model'
import { isShareableEvent } from '../core/room'
import type { RoomSnapshot } from '../core/room'
import type { SyncOp } from '../core/sync'
import type { PhotoLink, Transport, TransportStatus, Unsubscribe } from './types'

export type PresenceFrame =
  | { kind: 'peers'; peers: string[] }
  | { kind: 'peer-join'; peer: string }
  | { kind: 'peer-leave'; peer: string }

/**
 * 信令适配：P2PTransport 只依赖这个接口，不直接碰 CloudTransport。
 * 协调器把 CloudTransport 的 onSignal/onPresence/sendSignal 接到这里。
 */
export interface SignalingAdapter {
  sendSignal(to: string | undefined, data: unknown): void
  onSignal?: (from: string, data: unknown) => void
  onPresence?: (frame: PresenceFrame) => void
}

export interface P2PTransportOptions {
  myPeerId: string
  signaling: SignalingAdapter
  /** 任一对等通道首次就绪时触发，协调器据此把发送端切到 P2P。 */
  onReady?: () => void
  stunUrls?: string[]
}

const DEFAULT_STUN_URLS = ['stun:stun.l.google.com:19302']
const HEARTBEAT_MS = 5_000
const MISSED_FOR_CLOSE = 6
const MAX_PEERS = 4
const CHANNEL_LABEL = 'third-screen'

type PeerState = 'negotiating' | 'open' | 'closed'

interface Peer {
  pc: RTCPeerConnection
  channel: RTCDataChannel | null
  state: PeerState
  missedPings: number
  pendingPing: boolean
}

type Handler = (event: SpaceEvent) => void
type OpsHandler = (ops: SyncOp[]) => void
type SnapshotHandler = (snapshot: RoomSnapshot) => void
type StatusHandler = (status: TransportStatus) => void
type PhotoHandler = (frame: string | ArrayBuffer) => void

/**
 * 局域网模式：WebRTC DataChannel mesh（≤4 端），信令复用 Cloud WebSocket。
 * 发送端事件不上云（数据走 P2P），private 在发送前复用 isShareableEvent 过滤。
 * 任一端 WebRTC 不可用 / 协商失败 / 心跳断 → 协调器回退 Cloud，功能不中断。
 */
export class P2PTransport implements Transport {
  private readonly myPeerId: string
  private readonly stunUrls: string[]
  private readonly signaling: SignalingAdapter
  private readonly onReady?: () => void

  private peers = new Map<string, Peer>()
  private handlers = new Set<Handler>()
  private opsHandlers = new Set<OpsHandler>()
  private snapshotHandlers = new Set<SnapshotHandler>()
  private statusHandlers = new Set<StatusHandler>()
  private photoHandlers = new Set<PhotoHandler>()
  private currentStatus: TransportStatus = 'offline'
  private readyFired = false
  private closed = false
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null

  constructor(options: P2PTransportOptions) {
    this.myPeerId = options.myPeerId
    this.stunUrls = options.stunUrls ?? DEFAULT_STUN_URLS
    this.signaling = options.signaling
    this.onReady = options.onReady
  }

  async connect(_spaceId: string): Promise<void> {
    this.closed = false
    this.signaling.onSignal = (from, data) => {
      void this.handleSignal(from, data)
    }
    this.signaling.onPresence = (frame) => this.handlePresence(frame)

    if (typeof RTCPeerConnection === 'undefined') {
      this.setStatus('offline')
      return
    }
    this.setStatus('connecting')
    this.startHeartbeat()
  }

  subscribe(handler: Handler): Unsubscribe {
    this.handlers.add(handler)
    return () => this.handlers.delete(handler)
  }

  subscribeOps(handler: OpsHandler): Unsubscribe {
    this.opsHandlers.add(handler)
    return () => this.opsHandlers.delete(handler)
  }

  subscribeSnapshot(handler: SnapshotHandler): Unsubscribe {
    this.snapshotHandlers.add(handler)
    return () => this.snapshotHandlers.delete(handler)
  }

  subscribeStatus(handler: StatusHandler): Unsubscribe {
    this.statusHandlers.add(handler)
    handler(this.currentStatus)
    return () => this.statusHandlers.delete(handler)
  }

  send(event: SpaceEvent): void {
    // private 永不下发到对端，与 Cloud 路径策略一致（AGENTS.md 架构红线）。
    if (!isShareableEvent(event)) return
    const payload = JSON.stringify(event)
    for (const peer of this.peers.values()) {
      if (peer.state === 'open' && peer.channel) this.sendToChannel(peer, payload)
    }
  }

  /** todo / calendar op 只含空间可见文本元数据，无 private 分支（D043）。 */
  sendOps(ops: SyncOp[]): void {
    if (ops.length === 0) return
    const payload = JSON.stringify({ kind: 'ops', ops })
    for (const peer of this.peers.values()) {
      if (peer.state === 'open' && peer.channel) this.sendToChannel(peer, payload)
    }
  }

  status(): TransportStatus {
    return this.currentStatus
  }

  /** 照片只走已 open 的 DataChannel；云端不参与，也不排队等云端。 */
  photoLink(): PhotoLink {
    return this.hasOpenPeer() ? 'p2p' : 'none'
  }

  sendPhoto(frame: string | ArrayBuffer): number {
    let buffered = -1
    for (const peer of this.peers.values()) {
      if (peer.state !== 'open' || !peer.channel) continue
      try {
        if (typeof frame === 'string') peer.channel.send(frame)
        else peer.channel.send(frame)
        const pending = peer.channel.bufferedAmount ?? 0
        buffered = buffered < 0 ? pending : Math.max(buffered, pending)
      } catch {
        // 单条通道失败由 onclose / 心跳接管，不影响其它 peer。
      }
    }
    return buffered
  }

  subscribePhoto(handler: PhotoHandler): Unsubscribe {
    this.photoHandlers.add(handler)
    return () => {
      this.photoHandlers.delete(handler)
    }
  }

  close(): void {
    this.closed = true
    this.stopHeartbeat()
    for (const peerId of [...this.peers.keys()]) this.removePeer(peerId)
    this.signaling.onSignal = undefined
    this.signaling.onPresence = undefined
    this.readyFired = false
    this.handlers.clear()
    this.opsHandlers.clear()
    this.snapshotHandlers.clear()
    this.statusHandlers.clear()
    this.photoHandlers.clear()
    this.setStatus('offline')
  }

  private handlePresence(frame: PresenceFrame): void {
    if (this.closed) return
    if (frame.kind === 'peers') {
      for (const peer of frame.peers) this.ensurePeer(peer)
    } else if (frame.kind === 'peer-join') {
      this.ensurePeer(frame.peer)
    } else if (frame.kind === 'peer-leave') {
      this.removePeer(frame.peer)
    }
    this.recomputeStatus()
  }

  private ensurePeer(peerId: string): void {
    if (peerId === this.myPeerId) return
    if (this.peers.has(peerId)) return
    // mesh ≤4 端：第 5 端起不建 P2P，留给 Cloud 兜底。
    if (this.peers.size >= MAX_PEERS) return
    // glare 消除：字典序小的一端当 offerer，避免双方同时 createOffer。
    if (this.myPeerId < peerId) {
      void this.initiateOffer(peerId)
    }
    // myPeerId 较大时等待对端 offer，不主动发起。
  }

  private async initiateOffer(peerId: string): Promise<void> {
    if (this.peers.has(peerId)) return
    const pc = this.createPeerConnection(peerId)
    const channel = pc.createDataChannel(CHANNEL_LABEL)
    const peer: Peer = {
      pc,
      channel,
      state: 'negotiating',
      missedPings: 0,
      pendingPing: false,
    }
    this.attachChannel(peerId, peer, channel)
    this.peers.set(peerId, peer)
    this.recomputeStatus()
    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      this.signaling.sendSignal(peerId, { type: 'offer', sdp: offer.sdp })
    } catch {
      this.removePeer(peerId)
    }
  }

  private async handleSignal(from: string, data: unknown): Promise<void> {
    if (this.closed) return
    if (!data || typeof data !== 'object') return
    const d = data as Record<string, unknown>
    if (d.type === 'offer') {
      // 已在连接或达到上限则忽略，对端会回退 Cloud，不破坏既有 mesh。
      if (this.peers.has(from) || this.peers.size >= MAX_PEERS) return
      await this.acceptOffer(from, d.sdp as string)
      return
    }
    const peer = this.peers.get(from)
    if (!peer) return
    try {
      if (d.type === 'answer') {
        await peer.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp as string })
      } else if (d.type === 'ice') {
        await peer.pc.addIceCandidate(d.candidate as RTCIceCandidateInit)
      }
    } catch {
      // 单个信令失败不关闭整条连接，ICE 失败由连接状态变化兜底。
    }
  }

  private async acceptOffer(from: string, sdp: string): Promise<void> {
    const pc = this.createPeerConnection(from)
    const peer: Peer = {
      pc,
      channel: null,
      state: 'negotiating',
      missedPings: 0,
      pendingPing: false,
    }
    pc.ondatachannel = (e) => {
      peer.channel = e.channel
      this.attachChannel(from, peer, e.channel)
    }
    this.peers.set(from, peer)
    this.recomputeStatus()
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp })
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      this.signaling.sendSignal(from, { type: 'answer', sdp: answer.sdp })
    } catch {
      this.removePeer(from)
    }
  }

  private createPeerConnection(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: this.stunUrls }] })
    pc.onicecandidate = (e) => {
      if (!e.candidate) return
      this.signaling.sendSignal(peerId, { type: 'ice', candidate: e.candidate })
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removePeer(peerId)
      }
    }
    return pc
  }

  private attachChannel(peerId: string, peer: Peer, channel: RTCDataChannel): void {
    // 照片数据帧是二进制；显式声明 arraybuffer，避免默认 blob 多一次转换。
    try {
      channel.binaryType = 'arraybuffer'
    } catch {
      // 个别旧内核只读该属性，接收侧仍兼容 Blob 兜底。
    }
    channel.onopen = () => {
      const hadOpenBefore = this.hasOpenPeer()
      peer.state = 'open'
      peer.missedPings = 0
      peer.pendingPing = false
      this.recomputeStatus()
      // 从「无任何 open」变为「有 open」的首次跃迁触发 onReady。
      if (!this.readyFired && !hadOpenBefore && this.hasOpenPeer()) {
        this.readyFired = true
        this.onReady?.()
      }
    }
    channel.onclose = () => {
      this.removePeer(peerId)
    }
    channel.onmessage = (e) => this.handleChannelMessage(peer, e.data)
  }

  private handleChannelMessage(peer: Peer, data: unknown): void {
    // 照片数据帧是二进制，不参与 JSON 解析。
    if (typeof data !== 'string') {
      if (data instanceof ArrayBuffer) {
        this.dispatchPhoto(data)
        return
      }
      // 兜底：通道未按 arraybuffer 投递时（旧内核默认 blob）再转一次。
      if (typeof Blob !== 'undefined' && data instanceof Blob) {
        void data.arrayBuffer().then((buffer) => this.dispatchPhoto(buffer))
      }
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(data)
    } catch {
      return
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>
      if (obj.kind === 'ping') {
        this.sendToChannel(peer, JSON.stringify({ kind: 'pong', at: obj.at }))
        return
      }
      if (obj.kind === 'pong') {
        peer.missedPings = 0
        peer.pendingPing = false
        return
      }
      if (obj.kind === 'ops' && Array.isArray(obj.ops)) {
        const ops = obj.ops as SyncOp[]
        for (const handler of this.opsHandlers) handler(ops)
        return
      }
      // 照片控制帧（meta / nack / ack / error / cancel）交给照片订阅者；
      // 具体字段校验在 core/photoTransfer 里做，坏帧只会被丢弃。
      if (typeof obj.kind === 'string' && obj.kind.startsWith('photo-')) {
        this.dispatchPhoto(data)
        return
      }
    }
    // 其余视为 SpaceEvent 转发；渲染层的 zod 校验由 store / renderer 负责。
    const event = parsed as SpaceEvent
    for (const handler of this.handlers) handler(event)
  }

  private dispatchPhoto(frame: string | ArrayBuffer): void {
    for (const handler of this.photoHandlers) handler(frame)
  }

  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.heartbeatTimer = setInterval(() => this.beat(), HEARTBEAT_MS)
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private beat(): void {
    for (const [peerId, peer] of this.peers) {
      if (peer.state !== 'open' || !peer.channel) continue
      if (peer.pendingPing) {
        peer.missedPings += 1
        if (peer.missedPings >= MISSED_FOR_CLOSE) {
          this.removePeer(peerId)
          continue
        }
      } else {
        peer.pendingPing = true
        this.sendToChannel(peer, JSON.stringify({ kind: 'ping', at: Date.now() }))
      }
    }
    this.recomputeStatus()
  }

  private hasOpenPeer(): boolean {
    for (const peer of this.peers.values()) {
      if (peer.state === 'open') return true
    }
    return false
  }

  private recomputeStatus(): void {
    if (this.hasOpenPeer()) {
      this.setStatus('online')
    } else if (this.peers.size > 0) {
      this.setStatus('connecting')
    } else {
      this.setStatus('offline')
    }
  }

  private removePeer(peerId: string): void {
    const peer = this.peers.get(peerId)
    if (!peer) return
    try {
      peer.channel?.close()
    } catch {
      // 已关闭忽略
    }
    try {
      peer.pc.close()
    } catch {
      // 已关闭忽略
    }
    this.peers.delete(peerId)
    this.recomputeStatus()
  }

  private sendToChannel(peer: Peer, data: string): void {
    try {
      peer.channel?.send(data)
    } catch {
      // 发送失败由 onclose / 心跳接管
    }
  }

  private setStatus(next: TransportStatus): void {
    if (this.currentStatus === next) return
    this.currentStatus = next
    for (const handler of this.statusHandlers) handler(next)
  }
}
