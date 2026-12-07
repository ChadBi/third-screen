import { describe, expect, it } from 'vitest'
import type { MessageEvent, PresenceEvent } from '../../src/core/model'
import { MAX_EVENTS, reduceRoom } from '../../src/core/room'
import type { RoomSnapshot } from '../../src/core/room'
import { createSeedSpace, createSeedSpec } from '../../src/data/seed'

function seedSnapshot(): RoomSnapshot {
  const space = createSeedSpace(1_700_000_000_000)
  return { space, spec: createSeedSpec(space), events: [] }
}

function message(id: string, text: string): MessageEvent {
  return {
    id,
    type: 'message',
    authorId: 'm1',
    createdAt: 1_700_000_000_000,
    priority: 'normal',
    visibility: 'space',
    payload: { text },
  }
}

function presence(memberId: string, value: PresenceEvent['payload']['presence']): PresenceEvent {
  return {
    id: `p-${memberId}-${value}`,
    type: 'presence',
    authorId: 'm1',
    createdAt: 1_700_000_000_000,
    priority: 'normal',
    visibility: 'space',
    payload: { memberId, presence: value },
  }
}

describe('reduceRoom', () => {
  it('把最新留言写进 ticker，并截断到 24 字', () => {
    const next = reduceRoom(seedSnapshot(), message('e1', '这是一条超过二十四个字的留言用来测试截断逻辑是否正确'))
    const ticker = next.spec.slots.ticker.find((widget) => widget.type === 'note')

    expect(ticker?.props.text).toBe('这是一条超过二十四个字的留言用来测试截断逻辑是否')
    expect(next.events).toHaveLength(1)
  })

  it('presence 事件更新对应成员，不触碰留言', () => {
    const next = reduceRoom(seedSnapshot(), presence('m2', 'here'))
    const member = next.space.members.find((item) => item.id === 'm2')

    expect(member?.presence).toBe('here')
    expect(next.events).toHaveLength(1)
  })

  it('相同 id 的事件只归并一次', () => {
    const first = reduceRoom(seedSnapshot(), message('e-dup', '只出现一次'))
    const second = reduceRoom(first, message('e-dup', '只出现一次'))

    expect(second).toBe(first)
    expect(second.events).toHaveLength(1)
  })

  it('事件列表按最新在前保留上限', () => {
    let snapshot = seedSnapshot()

    for (let index = 0; index < MAX_EVENTS + 10; index += 1) {
      snapshot = reduceRoom(snapshot, message(`e-${index}`, `留言 ${index}`))
    }

    expect(snapshot.events).toHaveLength(MAX_EVENTS)
    expect(snapshot.events[0]?.id).toBe(`e-${MAX_EVENTS + 9}`)
  })
})
