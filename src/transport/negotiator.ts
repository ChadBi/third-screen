import type { SpaceEvent } from '../core/model'
import type { RoomSnapshot } from '../core/room'
import type { SyncOp } from '../core/sync'
import type { PhotoLink, Transport, TransportStatus, TransportKind, Unsubscribe } from './types'
import { CloudTransport } from './cloud'
import { P2PTransport } from './p2p'
import type { PresenceFrame, SignalingAdapter } from './p2p'

export interface NegotiatedTransportOptions {
  token: string
  baseUrl?: string
  webRTCSupported: boolean
  onKindChange?: (kind: TransportKind) => void
}

type Handler = (event: SpaceEvent) => void
type OpsHandler = (ops: SyncOp[]) => void
type SnapshotHandler = (snapshot: RoomSnapshot) => void
type StatusHandler = (status: TransportStatus) => void

const NEGOTIATION_TIMEOUT_MS = 8_000

/**
 * 协调器：对 spaceStore 暴露单个 Transport，内部在 Cloud 与 P2P 之间切换。
 * - 协商期 / 降级期走 Cloud；P2P 任一端 channel 就绪后，发送端切到 P2P（数据不上云）。
 * - Cloud WebSocket 全程保持，做信令与 peer 通知的控制面（避免 DO Hibernation 下漏事件）。
 * - 接收端同时订阅 Cloud + P2P，靠 store 的 event.id 去重兜底。
 * - WebRTC 不可用 / 8s 协商超时 / P2P 全断 → 回退 Cloud，功能不中断。
 */
export class NegotiatedTransport implements Transport {
  private readonly options: NegotiatedTransportOptions
  private cloud: CloudTransport | null = null
  private p2p: P2PTransport | null = null
  private active: 'cloud' | 'p2p' = 'cloud'
  private spaceId = ''
  private myPeerId = ''
  private negotiationTimer: ReturnType<typeof setTimeout> | null = null

  kind: TransportKind = 'cloud'

  private eventHandlers = new Set<Handler>()
  private opsHandlers = new Set<OpsHandler>()
  private snapshotHandlers = new Set<SnapshotHandler>()
  private statusHandlers = new Set<StatusHandler>()
  private photoHandlers = new Set<(frame: string | ArrayBuffer) => void>()
  private currentStatus: TransportStatus = 'offline'

  constructor(options: NegotiatedTransportOptions) {
    this.options = options
  }

  async connect(spaceId: string): Promise<void> {
    this.spaceId = spaceId
    this.active = 'cloud'

    this.cloud = new CloudTransport({
      token: this.options.token,
      baseUrl: this.options.baseUrl,
    })
    this.attachToTransport(this.cloud)
    this.cloud.onHello = (peer) => {
      this.myPeerId = peer
      if (this.options.webRTCSupported) this.startP2P()
    }

    await this.cloud.connect(spaceId)
    this.setKind('cloud')
  }

  subscribe(handler: Handler): Unsubscribe {
    this.eventHandlers.add(handler)
    return () => this.eventHandlers.delete(handler)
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
    if (this.active === 'p2p' && this.p2p && this.p2p.status() === 'online') {
      this.p2p.send(event)
      return
    }
    this.cloud?.send(event)
  }

  sendOps(ops: SyncOp[]): void {
    if (ops.length === 0) return
    if (this.active === 'p2p' && this.p2p && this.p2p.status() === 'online') {
      this.p2p.sendOps(ops)
      return
    }
    this.cloud?.sendOps(ops)
  }

  status(): TransportStatus {
    return this.currentStatus
  }

  /** 照片只在 P2P 已就绪且被选为活动通道时可用，否则明确返回 none。 */
  photoLink(): PhotoLink {
    if (this.active === 'p2p' && this.p2p && this.p2p.status() === 'online') {
      return this.p2p.photoLink()
    }
    return 'none'
  }

  sendPhoto(frame: string | ArrayBuffer): number {
    if (this.active === 'p2p' && this.p2p) return this.p2p.sendPhoto(frame)
    return -1
  }

  subscribePhoto(handler: (frame: string | ArrayBuffer) => void): Unsubscribe {
    this.photoHandlers.add(handler)
    return () => {
      this.photoHandlers.delete(handler)
    }
  }

  retry(): void {
    this.cloud?.retry()
  }

  close(): void {
    this.clearNegotiationTimer()
    this.p2p?.close()
    this.p2p = null
    this.cloud?.close()
    this.cloud = null
    this.active = 'cloud'
    this.kind = 'cloud'
    this.currentStatus = 'offline'
    this.eventHandlers.clear()
    this.opsHandlers.clear()
    this.snapshotHandlers.clear()
    this.statusHandlers.clear()
  }

  private attachToTransport(
    transport: CloudTransport | P2PTransport,
    onStatus?: (status: TransportStatus) => void,
  ): void {
    transport.subscribe((event) => this.dispatchEvent(event))
    transport.subscribeOps((ops) => this.dispatchOps(ops))
    transport.subscribeSnapshot((snapshot) => this.dispatchSnapshot(snapshot))
    transport.subscribePhoto((frame) => this.dispatchPhoto(frame))
    transport.subscribeStatus(onStatus ?? (() => this.recomputeStatus()))
  }

  private startP2P(): void {
    if (!this.cloud || this.p2p) return
    const cloud = this.cloud

    const signaling: SignalingAdapter = {
      sendSignal: (to, data) => cloud.sendSignal(to, data),
    }
    const p2p = new P2PTransport({
      myPeerId: this.myPeerId,
      signaling,
      onReady: () => this.onP2PReady(),
    })
    this.p2p = p2p

    // Cloud WS 上的信令帧与 presence 帧透传给 P2P。
    cloud.onSignal = (frame) => {
      if (frame.kind === 'signal') signaling.onSignal?.(frame.from, frame.data)
    }
    cloud.onPresence = (frame) => {
      signaling.onPresence?.(frame as PresenceFrame)
    }

    this.attachToTransport(p2p, (status) => {
      // P2P 全断即回退 Cloud；其余变化重算当前激活端状态。
      if (status === 'offline' && this.active === 'p2p') this.fallbackToCloud()
      else this.recomputeStatus()
    })

    void p2p.connect(this.spaceId)
    this.startNegotiationTimer()
  }

  private onP2PReady(): void {
    if (this.active === 'p2p') return
    this.clearNegotiationTimer()
    this.active = 'p2p'
    this.setKind('p2p')
  }

  private fallbackToCloud(): void {
    this.clearNegotiationTimer()
    this.active = 'cloud'
    this.setKind('cloud')
    this.p2p?.close()
    this.p2p = null
  }

  private startNegotiationTimer(): void {
    this.clearNegotiationTimer()
    this.negotiationTimer = setTimeout(() => {
      // 8s 内未 ready：放弃 P2P，保持 Cloud，不中断功能。
      if (this.active === 'p2p') return
      this.p2p?.close()
      this.p2p = null
      this.active = 'cloud'
      this.setKind('cloud')
    }, NEGOTIATION_TIMEOUT_MS)
  }

  private clearNegotiationTimer(): void {
    if (this.negotiationTimer !== null) {
      clearTimeout(this.negotiationTimer)
      this.negotiationTimer = null
    }
  }

  private dispatchEvent(event: SpaceEvent): void {
    for (const handler of this.eventHandlers) handler(event)
  }

  private dispatchOps(ops: SyncOp[]): void {
    for (const handler of this.opsHandlers) handler(ops)
  }

  private dispatchSnapshot(snapshot: RoomSnapshot): void {
    for (const handler of this.snapshotHandlers) handler(snapshot)
  }

  private dispatchPhoto(frame: string | ArrayBuffer): void {
    for (const handler of this.photoHandlers) handler(frame)
  }

  private recomputeStatus(): void {
    const active = this.active === 'p2p' && this.p2p ? this.p2p : this.cloud
    const next = active?.status() ?? 'offline'
    if (next === this.currentStatus) return
    this.currentStatus = next
    for (const handler of this.statusHandlers) handler(next)
  }

  private setKind(kind: TransportKind): void {
    if (this.kind === kind) return
    this.kind = kind
    this.options.onKindChange?.(kind)
    this.recomputeStatus()
  }
}
