import type { SpaceEvent } from './model'
import type { RoomSnapshot } from './room'
import type { SyncOp } from './sync'

export type ClientFrame =
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'ping'; at: number }
  // to 缺省表示广播给空间内所有其他端；data 是不透明信令负载（SDP / ICE），Worker 不解析
  | { kind: 'signal'; to?: string; data: unknown }
  // todo / calendar 字段级同步 op；payload 由 core/sync 校验（D046）
  | { kind: 'ops'; ops: SyncOp[] }

export type ServerFrame =
  | { kind: 'snapshot'; state: RoomSnapshot }
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'pong'; at: number }
  | { kind: 'error'; message: string }
  // Worker 透传对端信令，不解析 data
  | { kind: 'signal'; from: string; data: unknown }
  // 连接建立时告知本端 peerId
  | { kind: 'hello'; peer: string }
  // 当前在线的其他端
  | { kind: 'peers'; peers: string[] }
  | { kind: 'peer-join'; peer: string }
  | { kind: 'peer-leave'; peer: string }
  // 同步 op：服务端广播给所有端（含发送端，用于确认补发队列可清空）
  | { kind: 'ops'; ops: SyncOp[]; from?: string }

/** 只做结构解析；事件内容仍必须走 zod 校验。 */
export function parseClientFrame(raw: string): ClientFrame | null {
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null

    const frame = value as {
      kind?: unknown
      event?: unknown
      at?: unknown
      to?: unknown
      data?: unknown
      ops?: unknown
    }
    if (frame.kind === 'ping' && typeof frame.at === 'number') {
      return { kind: 'ping', at: frame.at }
    }

    if (frame.kind === 'ops' && Array.isArray(frame.ops)) {
      return { kind: 'ops', ops: frame.ops as SyncOp[] }
    }

    if (frame.kind === 'signal' && 'data' in frame) {
      const result: { kind: 'signal'; to?: string; data: unknown } = {
        kind: 'signal',
        data: frame.data,
      }
      if (typeof frame.to === 'string') result.to = frame.to
      return result
    }

    if (frame.kind !== 'event' || typeof frame.event !== 'object' || frame.event === null) {
      return null
    }

    return { kind: 'event', event: frame.event as SpaceEvent }
  } catch {
    return null
  }
}

export function parseServerFrame(raw: string): ServerFrame | null {
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null

    const frame = value as { kind?: unknown }
    if (frame.kind === 'snapshot') return value as ServerFrame
    if (frame.kind === 'event') return value as ServerFrame
    if (frame.kind === 'ops') return value as ServerFrame
    if (frame.kind === 'pong') return value as ServerFrame
    if (frame.kind === 'error') return value as ServerFrame
    if (frame.kind === 'signal') return value as ServerFrame
    if (frame.kind === 'hello') return value as ServerFrame
    if (frame.kind === 'peers') return value as ServerFrame
    if (frame.kind === 'peer-join') return value as ServerFrame
    if (frame.kind === 'peer-leave') return value as ServerFrame

    return null
  } catch {
    return null
  }
}
