import { describe, expect, it } from 'vitest'
import type { MessageEvent, PresenceEvent, RuleSet, SpaceEvent } from '../../src/core/model'
import { MAX_EVENTS, createPresetMode, reduceRoom } from '../../src/core/room'
import type { RoomSnapshot } from '../../src/core/room'
import { createSeedSpace, createSeedSpec } from '../../src/data/seed'

function seedSnapshot(): RoomSnapshot {
  const space = createSeedSpace(1_700_000_000_000)
  const spec = createSeedSpec(space)
  return { space, spec, mode: createPresetMode(spec), events: [] }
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
  it('留言只进事件流，不改写慢层 Schema', () => {
    const before = seedSnapshot()
    const next = reduceRoom(before, message('e1', '一条新留言'))

    expect(next.spec).toBe(before.spec)
    expect(next.events).toHaveLength(1)
  })

  it('presence 事件更新对应成员与 eta', () => {
    const next = reduceRoom(seedSnapshot(), {
      ...presence('m2', 'away'),
      payload: { memberId: 'm2', presence: 'away', eta: 1_700_000_900_000 },
    })
    const member = next.space.members.find((item) => item.id === 'm2')

    expect(member?.presence).toBe('away')
    expect(member?.eta).toBe(1_700_000_900_000)
  })

  it('成员移除事件不会移除 owner', () => {
    const removedMember = reduceRoom(seedSnapshot(), {
      id: 'm-member',
      type: 'member',
      authorId: 'm1',
      createdAt: 1_700_000_000_000,
      priority: 'normal',
      visibility: 'space',
      payload: { memberId: 'm3', action: 'remove' },
    })
    const removedOwner = reduceRoom(seedSnapshot(), {
      id: 'm-owner',
      type: 'member',
      authorId: 'm1',
      createdAt: 1_700_000_000_000,
      priority: 'normal',
      visibility: 'space',
      payload: { memberId: 'm1', action: 'remove' },
    })

    expect(removedMember.space.members.some((member) => member.id === 'm3')).toBe(false)
    expect(removedOwner.space.members.some((member) => member.id === 'm1')).toBe(true)
  })

  it('规则事件更新空间规则', () => {
    const rules: RuleSet = {
      quietStart: '22:30',
      quietEnd: '06:30',
      mainHoldMs: 90_000,
      tickerIntervalMs: 30_000,
    }

    const next = reduceRoom(seedSnapshot(), {
      id: 'm-rules',
      type: 'rules',
      authorId: 'm1',
      createdAt: 1_700_000_000_000,
      priority: 'normal',
      visibility: 'space',
      payload: { rules },
    })

    expect(next.space.rules).toEqual(rules)
  })

  it('reset 事件清空留言与投票，保留成员与规则', () => {
    let snapshot = seedSnapshot()
    snapshot = reduceRoom(snapshot, message('e-1', '清空前的留言'))
    snapshot = reduceRoom(snapshot, {
      id: 'v-1',
      type: 'vote',
      authorId: 'm2',
      createdAt: 1_700_000_000_000,
      priority: 'normal',
      visibility: 'space',
      payload: { pollId: 'poll-1', choice: 'A' },
    })

    const nextSpec = { ...snapshot.spec, meta: { ...snapshot.spec.meta, title: '清空后的今天' } }
    const reset: SpaceEvent = {
      id: 'reset-1',
      type: 'reset',
      authorId: 'm1',
      createdAt: 1_700_000_100_000,
      priority: 'normal',
      visibility: 'space',
      payload: { spec: nextSpec },
    }

    const next = reduceRoom(snapshot, reset)

    expect(next.events).toHaveLength(1)
    expect(next.events[0]?.id).toBe('reset-1')
    expect(next.spec.meta.title).toBe('清空后的今天')
    expect(next.mode?.history).toEqual([])
    expect(next.space.members).toEqual(snapshot.space.members)
    expect(next.space.rules).toEqual(snapshot.space.rules)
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
