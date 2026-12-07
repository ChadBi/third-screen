import type { SpaceEvent } from './model'
import type { RoomSnapshot } from './room'

export type ClientFrame =
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'ping'; at: number }

export type ServerFrame =
  | { kind: 'snapshot'; state: RoomSnapshot }
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'pong'; at: number }
  | { kind: 'error'; message: string }

/** 只做结构解析；事件内容仍必须走 zod 校验。 */
export function parseClientFrame(raw: string): ClientFrame | null {
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return null

    const frame = value as { kind?: unknown; event?: unknown; at?: unknown }
    if (frame.kind === 'ping' && typeof frame.at === 'number') {
      return { kind: 'ping', at: frame.at }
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
    if (frame.kind === 'pong') return value as ServerFrame
    if (frame.kind === 'error') return value as ServerFrame

    return null
  } catch {
    return null
  }
}
