import type { ScreenSpec, Space, SpaceEvent } from './model'

export const MAX_EVENTS = 50

/** 房间完整状态：服务端落库与客户端快照共用同一结构。 */
export interface RoomSnapshot {
  space: Space
  spec: ScreenSpec
  events: SpaceEvent[]
}

export function applyEventToSpace(space: Space, event: SpaceEvent): Space {
  if (event.type === 'presence') {
    return {
      ...space,
      members: space.members.map((member) =>
        member.id === event.payload.memberId
          ? { ...member, presence: event.payload.presence, eta: event.payload.eta }
          : member,
      ),
    }
  }

  if (event.type === 'member' && event.payload.action === 'remove') {
    return {
      ...space,
      members: space.members.filter(
        (member) => member.id !== event.payload.memberId || member.role === 'owner',
      ),
    }
  }

  if (event.type === 'rules') {
    return { ...space, rules: event.payload.rules }
  }

  return space
}

/** `private` 内容永不下发到显示端，v0.2 直接在服务端拒绝。 */
export function isShareableEvent(event: SpaceEvent): boolean {
  return event.visibility !== 'private'
}

/**
 * 事件归并成快照：按 event.id 去重，保证断线重连补发不会产生重复留言。
 * 屏上展示由 `scheduler` 从事件实时推导，不再改写 Schema（快层不写死进慢层）。
 */
export function reduceRoom(state: RoomSnapshot, event: SpaceEvent): RoomSnapshot {
  if (state.events.some((item) => item.id === event.id)) return state

  const space = applyEventToSpace(state.space, event)
  const events = [event, ...state.events].slice(0, MAX_EVENTS)

  return { space, spec: state.spec, events }
}
