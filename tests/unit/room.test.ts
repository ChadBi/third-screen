import { describe, expect, it } from 'vitest'
import type { MessageEvent, PresenceEvent, RuleSet, SpaceEvent } from '../../src/core/model'
import { MAX_EVENTS, createPresetMode, mergeRoomSnapshot, reduceRoom } from '../../src/core/room'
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

describe('mergeRoomSnapshot（FLAKE-01 回归）', () => {
  it('P2P 直达、云端尚未落库的消息不会被重连快照抹掉', () => {
    // 顺序：先由 P2P 收到增量事件，随后云端重连推来不含该事件的快照。
    const base = seedSnapshot()
    const local = reduceRoom(base, message('p2p-1', '断网仍同步'))
    const snapshot = { ...base }

    const merged = mergeRoomSnapshot(local, snapshot)

    expect(merged.events.map((event) => event.id)).toContain('p2p-1')
    expect(merged.events).toHaveLength(1)
  })

  it('重复 id 只保留一条，先快照后增量与先增量后快照结果一致', () => {
    const base = seedSnapshot()
    const event = message('e-shared', '同一条留言')

    const localFirst = mergeRoomSnapshot(reduceRoom(base, event), base)
    const snapshotFirst = mergeRoomSnapshot(base, reduceRoom(base, event))

    expect(localFirst.events).toHaveLength(1)
    expect(snapshotFirst.events).toHaveLength(1)
    expect(localFirst.events[0]?.id).toBe('e-shared')
  })

  it('事件按 createdAt 倒序，同类时间用 id 稳定排序', () => {
    const base = seedSnapshot()
    const older = { ...message('e-a', '旧'), createdAt: 1_000 }
    const newer = { ...message('e-b', '新'), createdAt: 2_000 }

    const merged = mergeRoomSnapshot(
      { ...base, events: [older] },
      { ...base, events: [newer] },
    )

    expect(merged.events.map((event) => event.id)).toEqual(['e-b', 'e-a'])
  })

  it('本地更新的 mode（P2P 直达的应用事件）不会被旧快照回退', () => {
    const base = seedSnapshot()
    const localMode = { ...createPresetMode(base.spec), version: 5, title: '本地新屏' }
    const incomingMode = { ...createPresetMode(base.spec), version: 3, title: '服务端旧屏' }

    const merged = mergeRoomSnapshot(
      { ...base, mode: localMode },
      { ...base, mode: incomingMode },
    )

    expect(merged.mode?.title).toBe('本地新屏')
    expect(merged.spec).toBe(localMode.spec)
  })
})
