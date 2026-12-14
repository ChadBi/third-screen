import type { SpaceEvent } from '../core/model'
import type { RoomSnapshot } from '../core/room'

export type TransportStatus = 'connecting' | 'online' | 'degraded' | 'offline'

/** 当前激活的传输实现，用于页脚展示与发送端路由。 */
export type TransportKind = 'local' | 'cloud' | 'p2p'

export type Unsubscribe = () => void

/**
 * 三种传输（单机 / 局域网 / 云端）共用的接口。
 * 业务层不允许判断具体实现，见 AGENTS.md 第 5 节。
 */
export interface Transport {
  connect(spaceId: string): Promise<void>
  subscribe(handler: (event: SpaceEvent) => void): Unsubscribe
  subscribeSnapshot(handler: (snapshot: RoomSnapshot) => void): Unsubscribe
  subscribeStatus(handler: (status: TransportStatus) => void): Unsubscribe
  send(event: SpaceEvent): void
  status(): TransportStatus
  close(): void
}
