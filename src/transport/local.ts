import type { SpaceEvent } from '../core/model'
import type { RoomSnapshot } from '../core/room'
import type { SyncOp } from '../core/sync'
import type { PhotoLink, Transport, TransportStatus, Unsubscribe } from './types'

type Handler = (event: SpaceEvent) => void
type OpsHandler = (ops: SyncOp[]) => void
type SnapshotHandler = (snapshot: RoomSnapshot) => void
type StatusHandler = (status: TransportStatus) => void

type LocalMessage =
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'ops'; ops: SyncOp[] }

function busKey(spaceId: string): string {
  return `third-screen:bus:${spaceId}`
}

/** 带 kind 的信封；仍兼容 v1 直接发送裸 SpaceEvent 的旧标签页。 */
function parseMessage(raw: string): LocalMessage | null {
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null

    const frame = value as { kind?: unknown; event?: unknown; ops?: unknown; type?: unknown }
    if (frame.kind === 'ops' && Array.isArray(frame.ops)) {
      return { kind: 'ops', ops: frame.ops as SyncOp[] }
    }
    if (frame.kind === 'event' && frame.event && typeof frame.event === 'object') {
      return { kind: 'event', event: frame.event as SpaceEvent }
    }
    if (typeof frame.type === 'string') {
      return { kind: 'event', event: value as SpaceEvent }
    }

    return null
  } catch {
    return null
  }
}

/**
 * 单机模式：同一浏览器的多个标签页通过 BroadcastChannel 通信。
 * 不支持 BroadcastChannel 时退化为 storage 事件。
 */
export class LocalTransport implements Transport {
  private channel: BroadcastChannel | null = null
  private handlers = new Set<Handler>()
  private opsHandlers = new Set<OpsHandler>()
  private snapshotHandlers = new Set<SnapshotHandler>()
  private statusHandlers = new Set<StatusHandler>()
  private spaceId = ''
  private currentStatus: TransportStatus = 'offline'
  private storageHandler: ((event: StorageEvent) => void) | null = null

  async connect(spaceId: string): Promise<void> {
    this.spaceId = spaceId
    this.setStatus('connecting')

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`third-screen:${spaceId}`)
      this.channel.onmessage = (message: MessageEvent<unknown>) => {
        if (typeof message.data === 'string') this.dispatch(message.data)
      }
    } else {
      this.storageHandler = (event) => {
        if (event.key !== busKey(this.spaceId) || !event.newValue) return
        this.dispatch(event.newValue)
      }
      window.addEventListener('storage', this.storageHandler)
    }

    this.setStatus('online')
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

  /** 单机模式的快照由 store 从 localStorage 读取，这里保持接口一致。 */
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
    this.post(JSON.stringify({ kind: 'event', event }))
  }

  sendOps(ops: SyncOp[]): void {
    if (ops.length === 0) return
    this.post(JSON.stringify({ kind: 'ops', ops }))
  }

  status(): TransportStatus {
    return this.currentStatus
  }

  /** 单机模式两端共用本机存储，照片本就在屏端可用，不需要也不应该走「发送」。 */
  photoLink(): PhotoLink {
    return 'none'
  }

  sendPhoto(_frame: string | ArrayBuffer): number {
    return -1
  }

  subscribePhoto(_handler: (frame: string | ArrayBuffer) => void): Unsubscribe {
    return () => {}
  }

  close(): void {
    this.channel?.close()
    this.channel = null

    if (this.storageHandler) {
      window.removeEventListener('storage', this.storageHandler)
      this.storageHandler = null
    }

    this.handlers.clear()
    this.opsHandlers.clear()
    this.snapshotHandlers.clear()
    this.statusHandlers.clear()
    this.setStatus('offline')
  }

  private post(payload: string): void {
    if (this.channel) {
      this.channel.postMessage(payload)
      return
    }

    localStorage.setItem(busKey(this.spaceId), payload)
  }

  private dispatch(raw: string): void {
    const message = parseMessage(raw)
    if (!message) return

    if (message.kind === 'ops') {
      for (const handler of this.opsHandlers) handler(message.ops)
      return
    }

    for (const handler of this.handlers) handler(message.event)
  }

  private setStatus(next: TransportStatus): void {
    if (this.currentStatus === next) return
    this.currentStatus = next
    for (const handler of this.statusHandlers) handler(next)
  }
}
