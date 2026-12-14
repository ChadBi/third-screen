import type { SpaceEvent } from '../core/model'
import type { RoomSnapshot } from '../core/room'
import type { SyncOp } from '../core/sync'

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
  subscribeOps(handler: (ops: SyncOp[]) => void): Unsubscribe
  subscribeSnapshot(handler: (snapshot: RoomSnapshot) => void): Unsubscribe
  subscribeStatus(handler: (status: TransportStatus) => void): Unsubscribe
  send(event: SpaceEvent): void
  /** todo / calendar 字段级同步 op；实现内部可按自身在线状态排队或丢弃。 */
  sendOps(ops: SyncOp[]): void
  status(): TransportStatus
  close(): void
  /** 手动重试：离线横幅上的「重试」立即发起一次连接，不等退避。 */
  retry?: () => void
}
