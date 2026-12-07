import { describe, expect, it } from 'vitest'
import type { MessageEvent, Space, SpaceEvent } from '../../src/core/model'
import { createSeedSpace, createSeedSpec } from '../../src/data/seed'
import {
  deriveTickerSpec,
  getQuietState,
  isQuietHours,
  visibleMessages,
} from '../../src/core/scheduler'

const MINUTE = 60_000

function at(hour: number, minute = 0): number {
  return new Date(2026, 11, 7, hour, minute).getTime()
}

interface MessageInput extends Partial<Omit<MessageEvent, 'id' | 'type' | 'payload'>> {
  id: string
  text: string
  wake?: boolean
}

function message(input: MessageInput): MessageEvent {
  const { id, text, wake, ...rest } = input

  return {
    type: 'message',
    authorId: 'm1',
    createdAt: at(12, 0),
    priority: 'normal',
    visibility: 'space',
    ...rest,
    id,
    payload: { text, wake },
  }
}

function everyoneOut(space: Space): Space {
  return {
    ...space,
    members: space.members.map((member) => ({ ...member, presence: 'away' })),
  }
}

describe('静默时段', () => {
  const rules = createSeedSpace().rules

  it('跨午夜区间判断正确', () => {
    expect(isQuietHours(at(23, 30), rules)).toBe(true)
    expect(isQuietHours(at(6, 59), rules)).toBe(true)
    expect(isQuietHours(at(7, 0), rules)).toBe(false)
    expect(isQuietHours(at(12, 0), rules)).toBe(false)
  })

  it('支持非跨午夜区间', () => {
    expect(isQuietHours(at(12, 30), { ...rules, quietStart: '12:00', quietEnd: '13:00' })).toBe(true)
    expect(isQuietHours(at(13, 0), { ...rules, quietStart: '12:00', quietEnd: '13:00' })).toBe(false)
  })

  it('统计睡觉人数与排队紧急留言，叫醒项单独返回', () => {
    const space = createSeedSpace()
    const now = at(23, 30)
    const queued = message({ id: 'q1', text: '排队', priority: 'urgent', createdAt: now - MINUTE })
    const wake = message({
      id: 'q2',
      text: '叫醒',
      priority: 'urgent',
      createdAt: now - 2 * MINUTE,
      wake: true,
    })

    const quiet = getQuietState(space, [queued, wake], now)

    expect(quiet.active).toBe(true)
    expect(quiet.sleeping).toBe(1)
    expect(quiet.queuedUrgent).toBe(1)
    expect(quiet.wakeMessage?.id).toBe('q2')
  })
})

describe('可见性与评分调度', () => {
  it('private 永不上屏，present 只在有人在场时上屏', () => {
    const space = everyoneOut(createSeedSpace())
    const events: SpaceEvent[] = [
      message({ id: 'p1', text: '私密', visibility: 'private' }),
      message({ id: 'p2', text: '仅在场', visibility: 'present' }),
      message({ id: 'p3', text: '公开' }),
    ]

    expect(visibleMessages(space, events, at(12, 0)).map((item) => item.id)).toEqual(['p3'])

    const someoneHome: Space = {
      ...space,
      members: space.members.map((member, index) =>
        index === 0 ? { ...member, presence: 'here' } : member,
      ),
    }
    expect(visibleMessages(someoneHome, events, at(12, 0)).map((item) => item.id)).toContain('p2')
  })

  it('紧急项 15 分钟后让位给普通项', () => {
    const space = createSeedSpace()
    const urgent = message({
      id: 'u1',
      text: '紧急',
      priority: 'urgent',
      createdAt: at(12, 0),
    })
    const normal = message({ id: 'n1', text: '普通', createdAt: at(12, 0) })

    expect(visibleMessages(space, [normal, urgent], at(12, 1))[0]?.id).toBe('u1')
    expect(visibleMessages(space, [normal, urgent], at(12, 16))[0]?.id).toBe('n1')
  })

  it('调度器只替换 ticker 文案，不改原 Schema', () => {
    const space = createSeedSpace()
    const spec = createSeedSpec(space)
    const live = deriveTickerSpec(spec, space, [message({ id: 'm1', text: '排到最前面' })], at(12, 0), 0)
    const ticker = live.slots.ticker.find((widget) => widget.type === 'note')

    expect(ticker?.props.text).toBe('排到最前面')
    expect(spec.slots.ticker[0]?.props.text).not.toBe('排到最前面')
  })
})
