import type { SpaceEvent } from '../core/model'
import { parseServerFrame } from '../core/protocol'
import type { ServerFrame } from '../core/protocol'
import type { RoomSnapshot } from '../core/room'
import type { SyncOp } from '../core/sync'
import type { PhotoLink, Transport, TransportStatus, Unsubscribe } from './types'

type Handler = (event: SpaceEvent) => void
type OpsHandler = (ops: SyncOp[]) => void
type SnapshotHandler = (snapshot: RoomSnapshot) => void
type StatusHandler = (status: TransportStatus) => void

type OutboxFrame = { kind: 'event'; event: SpaceEvent } | { kind: 'ops'; ops: SyncOp[] }

const MAX_OUTBOX = 50
const BASE_DELAY_MS = 500
const MAX_DELAY_MS = 15_000
const HEARTBEAT_MS = 5_000
const MISSED_FOR_DEGRADED = 3
const MISSED_FOR_RECONNECT = 6

export interface CloudTransportOptions {
  token: string
  /** Worker 地址；留空表示与页面同源（本地通过 Vite 代理）。 */
  baseUrl?: string
}

/** 指数退避，附加少量抖动，避免多端同时重连。 */
export function computeBackoff(attempt: number, random: () => number = Math.random): number {
  const exponential = BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1)
  return Math.min(exponential, MAX_DELAY_MS) + Math.floor(random() * 250)
}

export function buildWebSocketUrl(
  baseUrl: string,
  spaceId: string,
  token: string,
  origin: string,
): string {
  const url = new URL(baseUrl.trim() || origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.pathname = `/api/rooms/${encodeURIComponent(spaceId)}/ws`
  url.search = new URLSearchParams({ token }).toString()
  url.hash = ''
  return url.toString()
}

/**
 * 云端模式：WebSocket + 指数退避重连。
 * 断线期间事件进入有界队列，恢复后按原顺序补发；服务端按 id 去重。
 */
export class CloudTransport implements Transport {
  private baseUrl: string
  private token: string
  private spaceId = ''
  private socket: WebSocket | null = null
  private handlers = new Set<Handler>()
  private opsHandlers = new Set<OpsHandler>()
  private snapshotHandlers = new Set<SnapshotHandler>()
  private statusHandlers = new Set<StatusHandler>()
  private currentStatus: TransportStatus = 'offline'
  private attempt = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private closed = false
  private outbox: OutboxFrame[] = []
  private onlineHandler: (() => void) | null = null
  private offlineHandler: (() => void) | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private pendingPingAt: number | null = null
  private missedPings = 0
  // 信令钩子：P2P 协商期间由协调器注入，复用这条 WS 做信令与 peer 通知。
  onSignal?: (frame: ServerFrame) => void
  onHello?: (peer: string) => void
  onPresence?: (frame: ServerFrame) => void

  constructor(options: CloudTransportOptions) {
    this.token = options.token
    this.baseUrl = options.baseUrl ?? ''
  }

  async connect(spaceId: string): Promise<void> {
    this.spaceId = spaceId
    this.closed = false
    this.attempt = 0

    if (typeof window !== 'undefined') {
      this.onlineHandler = () => {
        if (this.closed) return
        this.clearTimer()
        this.openSocket()
      }
      this.offlineHandler = () => {
        this.setStatus('offline')
        this.socket?.close()
      }
      window.addEventListener('online', this.onlineHandler)
      window.addEventListener('offline', this.offlineHandler)
    }

    this.openSocket()
  }

  subscribe(handler: Handler): Unsubscribe {
    this.handlers.add(handler)
    return () => {
      this.handlers.delete(handler)
    }
  }

  subscribeOps(handler: OpsHandler): Unsubscribe {
    this.opsHandlers.add(handler)
    return () => {
      this.opsHandlers.delete(handler)
    }
  }

  subscribeSnapshot(handler: SnapshotHandler): Unsubscribe {
    this.snapshotHandlers.add(handler)
    return () => {
      this.snapshotHandlers.delete(handler)
    }
  }

  subscribeStatus(handler: StatusHandler): Unsubscribe {
    this.statusHandlers.add(handler)
    handler(this.currentStatus)
    return () => {
      this.statusHandlers.delete(handler)
    }
  }

  send(event: SpaceEvent): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ kind: 'event', event }))
      return
    }

    if (this.outbox.some((frame) => frame.kind === 'event' && frame.event.id === event.id)) return
    this.outbox.push({ kind: 'event', event })
    if (this.outbox.length > MAX_OUTBOX) this.outbox.shift()
  }

  /** 离线时 op 进有界队列；服务端按 op.id 去重，重放不会重复生效。 */
  sendOps(ops: SyncOp[]): void {
    if (ops.length === 0) return

    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ kind: 'ops', ops }))
      return
    }

    const queued = new Set(
      this.outbox.flatMap((frame) =>
        frame.kind === 'ops' ? frame.ops.map((op) => op.id) : [],
      ),
    )
    const fresh = ops.filter((op) => !queued.has(op.id))
    if (fresh.length === 0) return

    this.outbox.push({ kind: 'ops', ops: fresh })
    if (this.outbox.length > MAX_OUTBOX) this.outbox.shift()
  }

  /** 发送 P2P 信令；to 缺省表示广播给空间内其他端。 */
  sendSignal(to: string | undefined, data: unknown): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return
    const frame: { kind: 'signal'; to?: string; data: unknown } = { kind: 'signal', data }
    if (to) frame.to = to
    this.socket.send(JSON.stringify(frame))
  }

  status(): TransportStatus {
    return this.currentStatus
  }

  /** 云端不承载照片：照片只走 P2P 直连（D084），这里不排队也不兜底。 */
  photoLink(): PhotoLink {
    return 'none'
  }

  sendPhoto(_frame: string | ArrayBuffer): number {
    return -1
  }

  subscribePhoto(_handler: (frame: string | ArrayBuffer) => void): Unsubscribe {
    return () => {}
  }

  /** 用户点「重试」：跳过退避，立刻换一条新连接。 */
  retry(): void {
    if (this.closed) return

    this.clearTimer()
    this.attempt = 0
    this.stopHeartbeat()

    const socket = this.socket
    this.socket = null
    if (socket) {
      // 摘掉 onclose，避免旧连接的回调再排一次重连
      socket.onclose = null
      socket.onerror = null
      try {
        socket.close()
      } catch {
        // 已关闭则忽略
      }
    }

    this.setStatus('offline')
    this.openSocket()
  }

  close(): void {
    this.closed = true
    this.clearTimer()
    this.stopHeartbeat()

    if (this.onlineHandler && typeof window !== 'undefined') {
      window.removeEventListener('online', this.onlineHandler)
      this.onlineHandler = null
    }

    if (this.offlineHandler && typeof window !== 'undefined') {
      window.removeEventListener('offline', this.offlineHandler)
      this.offlineHandler = null
    }

    this.socket?.close()
    this.socket = null
    this.outbox = []
    this.setStatus('offline')
    this.handlers.clear()
    this.opsHandlers.clear()
    this.snapshotHandlers.clear()
    this.statusHandlers.clear()
  }

  private openSocket(): void {
    if (this.closed || !this.spaceId) return
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return

    const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin
    const url = buildWebSocketUrl(this.baseUrl, this.spaceId, this.token, origin)

    this.setStatus('connecting')

    let socket: WebSocket
    try {
      socket = new WebSocket(url)
    } catch {
      this.scheduleReconnect()
      return
    }

    this.socket = socket

    socket.onopen = () => {
      if (this.socket !== socket) return
      this.attempt = 0
      this.setStatus('online')
      this.flush()
      this.startHeartbeat()
    }

    socket.onmessage = (message) => {
      this.handleMessage(message.data)
    }

    socket.onerror = () => {
      // onclose 会接管重连，这里不重复处理
    }

    socket.onclose = () => {
      if (this.socket === socket) this.socket = null
      this.stopHeartbeat()
      if (this.closed) return

      this.setStatus('offline')
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      this.scheduleReconnect()
    }
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== 'string') return

    const frame = parseServerFrame(data)
    if (!frame) return

    if (frame.kind === 'pong') {
      this.pendingPingAt = null
      this.missedPings = 0
      if (this.currentStatus === 'degraded') this.setStatus('online')
      return
    }

    // 信令帧透传给协调器（P2P 用），不进入事件流。
    if (frame.kind === 'signal') {
      this.onSignal?.(frame)
      return
    }
    if (frame.kind === 'hello') {
      this.onHello?.(frame.peer)
      return
    }
    if (frame.kind === 'peers' || frame.kind === 'peer-join' || frame.kind === 'peer-leave') {
      this.onPresence?.(frame)
      return
    }

    if (frame.kind === 'snapshot') {
      for (const handler of this.snapshotHandlers) handler(frame.state)
      return
    }

    if (frame.kind === 'ops') {
      for (const handler of this.opsHandlers) handler(frame.ops)
      return
    }

    if (frame.kind === 'event') {
      for (const handler of this.handlers) handler(frame.event)
    }
  }

  private flush(): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return

    const pending = this.outbox
    this.outbox = []
    for (const frame of pending) {
      this.socket.send(JSON.stringify(frame))
    }
  }

  private scheduleReconnect(): void {
    if (this.closed) return

    this.clearTimer()
    this.attempt += 1
    const delay = computeBackoff(this.attempt)

    this.timer = setTimeout(() => {
      this.timer = null
      this.openSocket()
    }, delay)
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  /**
   * 心跳：连续 3 次没有 pong 标记为 degraded（屏幕继续显示最后一帧），
   * 连续 6 次主动断开交给重连逻辑，避免"假在线"。
   */
  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.heartbeatTimer = setInterval(() => this.beat(), HEARTBEAT_MS)
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    this.pendingPingAt = null
    this.missedPings = 0
  }

  private beat(): void {
    const socket = this.socket
    if (!socket || socket.readyState !== WebSocket.OPEN) return

    if (this.pendingPingAt !== null) {
      this.missedPings += 1
      if (this.missedPings >= MISSED_FOR_DEGRADED) this.setStatus('degraded')
      if (this.missedPings >= MISSED_FOR_RECONNECT) {
        socket.close()
      }
      return
    }

    const at = Date.now()
    this.pendingPingAt = at
    try {
      socket.send(JSON.stringify({ kind: 'ping', at }))
    } catch {
      // 发送失败由 onclose 接管
    }
  }

  private setStatus(next: TransportStatus): void {
    if (this.currentStatus === next) return
    this.currentStatus = next
    for (const handler of this.statusHandlers) handler(next)
  }
}
