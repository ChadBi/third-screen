import type { SpaceEvent } from '../core/model'
import type { RoomSnapshot } from '../core/room'
import type { Transport, TransportStatus, Unsubscribe } from './types'

type Handler = (event: SpaceEvent) => void
type SnapshotHandler = (snapshot: RoomSnapshot) => void
type StatusHandler = (status: TransportStatus) => void

function busKey(spaceId: string): string {
  return `third-screen:bus:${spaceId}`
}

/**
 * 单机模式：同一浏览器的多个标签页通过 BroadcastChannel 通信。
 * 不支持 BroadcastChannel 时退化为 storage 事件。
 */
export class LocalTransport implements Transport {
  private channel: BroadcastChannel | null = null
  private handlers = new Set<Handler>()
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
      this.channel.onmessage = (message: MessageEvent<SpaceEvent>) => {
        this.emit(message.data)
      }
    } else {
      this.storageHandler = (event) => {
        if (event.key !== busKey(this.spaceId) || !event.newValue) return
        try {
          this.emit(JSON.parse(event.newValue) as SpaceEvent)
        } catch {
          // 忽略非法消息，不能让一条坏数据打断屏幕
        }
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
    if (this.channel) {
      this.channel.postMessage(event)
      return
    }

    localStorage.setItem(busKey(this.spaceId), JSON.stringify(event))
  }

  status(): TransportStatus {
    return this.currentStatus
  }

  close(): void {
    this.channel?.close()
    this.channel = null

    if (this.storageHandler) {
      window.removeEventListener('storage', this.storageHandler)
      this.storageHandler = null
    }

    this.handlers.clear()
    this.snapshotHandlers.clear()
    this.statusHandlers.clear()
    this.setStatus('offline')
  }

  private setStatus(next: TransportStatus): void {
    if (this.currentStatus === next) return
    this.currentStatus = next
    for (const handler of this.statusHandlers) handler(next)
  }

  private emit(event: SpaceEvent): void {
    for (const handler of this.handlers) handler(event)
  }
}
