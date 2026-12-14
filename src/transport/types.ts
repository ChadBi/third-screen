import type { SpaceEvent } from '../core/model'
import type { RoomSnapshot } from '../core/room'
import type { SyncOp } from '../core/sync'

export type TransportStatus = 'connecting' | 'online' | 'degraded' | 'offline'

/** 当前激活的传输实现，用于页脚展示与发送端路由。 */
export type TransportKind = 'local' | 'cloud' | 'p2p'

/**
 * 照片这类大载荷只允许走局域网直连（D083）：没有直连时业务层必须提示，
 * 不允许悄悄退到云端，也不允许假装成功。
 */
export type PhotoLink = 'p2p' | 'none'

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
  /** 照片直连是否可用；只有 P2P 实现会返回 `p2p`。 */
  photoLink(): PhotoLink
  /**
   * 发送一帧照片（控制帧为 JSON 文本，数据帧为 ArrayBuffer）。
   * 返回发送后通道缓冲字节数；无直连或通道异常返回 -1。
   */
  sendPhoto(frame: string | ArrayBuffer): number
  subscribePhoto(handler: (frame: string | ArrayBuffer) => void): Unsubscribe
  close(): void
  /** 手动重试：离线横幅上的「重试」立即发起一次连接，不等退避。 */
  retry?: () => void
}
