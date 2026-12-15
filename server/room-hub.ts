import { randomUUID } from 'node:crypto'
import type { RawData, WebSocket } from 'ws'
import { safeParseAiSpec } from '../src/ai/validate'
import type { SpaceEvent } from '../src/core/model'
import { parseClientFrame } from '../src/core/protocol'
import type { RoomSnapshot } from '../src/core/room'
import { isShareableEvent, normalizeMode, reduceRoom } from '../src/core/room'
import { spaceEventSchema } from '../src/core/schema'
import { formatIssues, validateDoc } from '../src/core/spec/validate'
import { applySyncOps, emptySyncState, normalizeSyncState, parseSyncOps } from '../src/core/sync'
import type { Logger } from './logger'
import type { Store } from './store'

interface Peer {
  id: string
  socket: WebSocket
  alive: boolean
}

const HEARTBEAT_MS = 30_000
const WS_OPEN = 1

/**
 * 空间连接与广播：
 * 事件先落库再广播，断线重连会从快照补齐；
 * 客户端补发的事件按 id 去重，重复 op 不落库也不广播。
 */
export class RoomHub {
  private store: Store
  private logger: Logger
  private rooms = new Map<string, Map<string, Peer>>()
  private heartbeat: ReturnType<typeof setInterval>

  constructor(store: Store, logger: Logger) {
    this.store = store
    this.logger = logger
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS)
    this.heartbeat.unref()
  }

  connect(spaceId: string, socket: WebSocket): void {
    const snapshot = this.loadSnapshot(spaceId)
    if (!snapshot) {
      socket.close(1008, 'space_not_found')
      return
    }

    const peer: Peer = { id: randomUUID(), socket, alive: true }
    const peers = this.rooms.get(spaceId) ?? new Map<string, Peer>()
    const others = [...peers.values()].map((item) => item.id)
    peers.set(peer.id, peer)
    this.rooms.set(spaceId, peers)

    this.send(socket, { kind: 'hello', peer: peer.id })
    this.send(socket, { kind: 'peers', peers: others })
    this.send(socket, { kind: 'snapshot', state: snapshot })
    this.broadcast(spaceId, { kind: 'peer-join', peer: peer.id }, peer.id)

    socket.on('pong', () => {
      peer.alive = true
    })

    socket.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) return
      this.handleMessage(spaceId, peer, data.toString())
    })

    socket.on('close', () => this.leave(spaceId, peer.id))
    socket.on('error', () => {
      // 连接错误交给 close 事件统一清理
    })

    this.logger.debug('ws connected', { spaceId, peer: peer.id, peers: peers.size })
  }

  closeAll(): void {
    clearInterval(this.heartbeat)
    for (const peers of this.rooms.values()) {
      for (const peer of peers.values()) {
        try {
          peer.socket.close(1001, 'server_shutdown')
        } catch {
          // 已断开则忽略
        }
      }
    }
    this.rooms.clear()
  }

  private handleMessage(spaceId: string, peer: Peer, raw: string): void {
    const frame = parseClientFrame(raw)
    if (!frame) {
      this.sendError(peer.socket, '事件帧格式不合法')
      return
    }

    // 心跳只用于探测链路，不落库、不广播。
    if (frame.kind === 'ping') {
      this.send(peer.socket, { kind: 'pong', at: frame.at })
      return
    }

    // P2P 信令：不解析 SDP/ICE、不落库，按 to 定向转发。
    if (frame.kind === 'signal') {
      const out = { kind: 'signal', from: peer.id, data: frame.data }
      if (typeof frame.to === 'string' && frame.to.length > 0) {
        this.sendToPeer(spaceId, frame.to, out)
      } else {
        this.broadcast(spaceId, out, peer.id)
      }
      return
    }

    if (frame.kind === 'ops') {
      this.handleOps(spaceId, peer, frame.ops)
      return
    }

    const parsed = spaceEventSchema.safeParse(frame.event)
    if (!parsed.success) {
      this.sendError(peer.socket, '事件内容不合法')
      return
    }

    let event: SpaceEvent = parsed.data
    if (!isShareableEvent(event)) {
      this.sendError(peer.socket, 'private 内容不允许上云')
      return
    }

    // mode / reset 都携带完整屏，必须再过一次 AI 白名单，不能只信任客户端。
    if (event.type === 'mode' || event.type === 'reset') {
      const validated = safeParseAiSpec(event.payload.spec)
      if (!validated.ok) {
        this.sendError(peer.socket, `屏幕不符合 AI 边界：${validated.error}`)
        return
      }
      event =
        event.type === 'mode'
          ? { ...event, payload: { ...event.payload, spec: validated.spec } }
          : { ...event, payload: { spec: validated.spec } }
    }

    const snapshot = this.loadSnapshot(spaceId)
    if (!snapshot) return

    if (
      snapshot.events.some((item) => item.id === event.id) ||
      this.store.hasSeen(spaceId, event.id)
    ) {
      return
    }

    const next = reduceRoom(snapshot, event)
    this.store.saveSnapshot(spaceId, next)
    this.store.markSeen(spaceId, event.id, Date.now())
    this.broadcast(spaceId, { kind: 'event', event })
  }

  private handleOps(spaceId: string, peer: Peer, raw: unknown): void {
    const ops = parseSyncOps(raw)
    if (!ops) {
      this.sendError(peer.socket, '同步数据不合法')
      return
    }

    // 文档域只收合法 ScreenDoc：非法文档不得进入空间快照。
    for (const op of ops) {
      if (op.domain !== 'doc') continue
      const json = op.fields.json?.v
      if (typeof json !== 'string') {
        this.sendError(peer.socket, '屏幕文档不合法：缺少 JSON')
        return
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(json)
      } catch {
        this.sendError(peer.socket, '屏幕文档不合法：JSON 无法解析')
        return
      }

      const checked = validateDoc(parsed, { origin: 'manual' })
      if (!checked.ok) {
        this.sendError(peer.socket, `屏幕文档不合法：${formatIssues(checked.issues)}`)
        return
      }
    }

    const snapshot = this.loadSnapshot(spaceId)
    if (!snapshot) return

    const base = snapshot.sync ?? emptySyncState()
    const nextSync = applySyncOps(base, ops)
    if (nextSync === base) return

    const next: RoomSnapshot = { ...snapshot, sync: nextSync }
    this.store.saveSnapshot(spaceId, next)

    // 回广播给发送端，客户端据此清空本地待发队列。
    this.broadcast(spaceId, { kind: 'ops', ops, from: peer.id })
  }

  private leave(spaceId: string, peerId: string): void {
    const peers = this.rooms.get(spaceId)
    if (!peers) return

    peers.delete(peerId)
    if (peers.size === 0) this.rooms.delete(spaceId)
    this.broadcast(spaceId, { kind: 'peer-leave', peer: peerId })
  }

  private loadSnapshot(spaceId: string): RoomSnapshot | null {
    const parsed = this.store.getSnapshot(spaceId)
    if (!parsed || !parsed.space || !parsed.spec) return null

    return {
      space: parsed.space,
      spec: parsed.spec,
      mode: normalizeMode(parsed.mode, parsed.spec),
      events: Array.isArray(parsed.events) ? parsed.events : [],
      sync: normalizeSyncState(parsed.sync),
    }
  }

  private beat(): void {
    for (const peers of this.rooms.values()) {
      for (const peer of peers.values()) {
        if (!peer.alive) {
          peer.socket.terminate()
          continue
        }
        peer.alive = false
        try {
          peer.socket.ping()
        } catch {
          // 发送失败由 close 事件清理
        }
      }
    }
  }

  private broadcast(spaceId: string, frame: unknown, exceptPeerId?: string): void {
    const peers = this.rooms.get(spaceId)
    if (!peers) return

    const payload = JSON.stringify(frame)
    for (const peer of peers.values()) {
      if (peer.id === exceptPeerId) continue
      if (peer.socket.readyState !== WS_OPEN) continue
      try {
        peer.socket.send(payload)
      } catch {
        // 单个连接异常不影响其他端
      }
    }
  }

  private sendToPeer(spaceId: string, peerId: string, frame: unknown): void {
    const peer = this.rooms.get(spaceId)?.get(peerId)
    if (!peer) return
    this.send(peer.socket, frame)
  }

  private send(socket: WebSocket, frame: unknown): void {
    if (socket.readyState !== WS_OPEN) return
    try {
      socket.send(JSON.stringify(frame))
    } catch {
      // 连接已断开则忽略
    }
  }

  private sendError(socket: WebSocket, message: string): void {
    this.send(socket, { kind: 'error', message })
  }
}
