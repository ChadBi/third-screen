import type { ScreenSpec, Space, SpaceEvent } from './model'

export const MAX_EVENTS = 50

/** 房间完整状态：服务端落库与客户端快照共用同一结构。 */
export interface RoomSnapshot {
  space: Space
  spec: ScreenSpec
  events: SpaceEvent[]
}

/** 最新留言上屏：写到 ticker 槽，最多 24 字，避免撑破布局。 */
export function applyMessageToSpec(spec: ScreenSpec, text: string): ScreenSpec {
  const ticker = spec.slots.ticker
  const index = ticker.findIndex((widget) => widget.type === 'note')
  const nextText = text.slice(0, 24)

  if (index === -1) {
    return {
      ...spec,
      slots: {
        ...spec.slots,
        ticker: [
          ...ticker,
          {
            id: `w-live-${Date.now()}`,
            type: 'note',
            slot: 'ticker',
            props: { text: nextText },
            visibility: 'space',
          },
        ],
      },
    }
  }

  return {
    ...spec,
    slots: {
      ...spec.slots,
      ticker: ticker.map((widget, current) =>
        current === index ? { ...widget, props: { ...widget.props, text: nextText } } : widget,
      ),
    },
  }
}

export function applyEventToSpace(space: Space, event: SpaceEvent): Space {
  if (event.type !== 'presence') return space

  return {
    ...space,
    members: space.members.map((member) =>
      member.id === event.payload.memberId
        ? { ...member, presence: event.payload.presence, eta: event.payload.eta }
        : member,
    ),
  }
}

/** `private` 内容永不下发到显示端，v0.2 直接在服务端拒绝。 */
export function isShareableEvent(event: SpaceEvent): boolean {
  return event.visibility !== 'private'
}

/**
 * 事件归并成快照：按 event.id 去重，保证断线重连补发不会产生重复留言。
 */
export function reduceRoom(state: RoomSnapshot, event: SpaceEvent): RoomSnapshot {
  if (state.events.some((item) => item.id === event.id)) return state

  const space = applyEventToSpace(state.space, event)
  const spec = event.type === 'message' ? applyMessageToSpec(state.spec, event.payload.text) : state.spec
  const events = [event, ...state.events].slice(0, MAX_EVENTS)

  return { space, spec, events }
}
