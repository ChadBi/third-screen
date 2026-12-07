import type { SpaceEvent } from '../core/model'
import type { Transport, TransportStatus } from './types'

type Handler = (event: SpaceEvent) => void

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
  private spaceId = ''
  private currentStatus: TransportStatus = 'offline'
  private storageHandler: ((event: StorageEvent) => void) | null = null

  async connect(spaceId: string): Promise<void> {
    this.spaceId = spaceId
    this.currentStatus = 'connecting'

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

    this.currentStatus = 'online'
  }

  subscribe(handler: Handler): () => void {
    this.handlers.add(handler)
    return () => {
      this.handlers.delete(handler)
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
    this.currentStatus = 'offline'
  }

  private emit(event: SpaceEvent): void {
    for (const handler of this.handlers) handler(event)
  }
}
