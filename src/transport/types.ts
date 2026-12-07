import type { SpaceEvent } from '../core/model'

export type TransportStatus = 'connecting' | 'online' | 'degraded' | 'offline'

/**
 * 三种传输（单机 / 局域网 / 云端）共用的接口。
 * 业务层不允许判断具体实现，见 AGENTS.md 第 5 节。
 */
export interface Transport {
  connect(spaceId: string): Promise<void>
  subscribe(handler: (event: SpaceEvent) => void): () => void
  send(event: SpaceEvent): void
  status(): TransportStatus
  close(): void
}
