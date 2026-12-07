import { describe, expect, it } from 'vitest'
import { safeValidateScreenSpec } from '../../src/core/schema'
import { TEMPLATES, buildTemplateSpec } from '../../src/core/templates'
import { buildTodaySpec, nextFestival } from '../../src/core/today'
import { tallyVotes } from '../../src/core/votes'
import type { VoteEvent } from '../../src/core/model'
import { createSeedSpace } from '../../src/data/seed'

const T0 = new Date(2026, 2, 10, 12, 0, 0).getTime()

describe('3 个模板', () => {
  it('每个模板都能通过通用 Schema', () => {
    for (const template of TEMPLATES) {
      const space = { ...createSeedSpace(T0), type: template.spaceType }
      expect(safeValidateScreenSpec(buildTemplateSpec(template.id, space)).ok).toBe(true)
    }
  })

  it('模板只改慢层，不复制成员与规则', () => {
    const space = createSeedSpace(T0)
    const spec = buildTemplateSpec('home', space)

    expect(spec.theme.mode).toBe('home-warm')
    expect(space.members).toHaveLength(4)
    expect(space.rules.quietStart).toBe('23:00')
  })
})

describe('今天的屏', () => {
  it('临近节日时用倒计时，并给出节日理由', () => {
    const space = createSeedSpace(T0)
    const now = new Date(2026, 11, 20, 12, 0, 0).getTime()
    const festival = nextFestival(now)

    expect(festival?.name).toBe('圣诞')
    expect(festival?.days).toBe(5)

    const today = buildTodaySpec(space, now)
    expect(today.spec.slots.main[0]?.type).toBe('countdown')
    expect(today.reason).toContain('圣诞')
    expect(today.spec.slots.ticker[0]?.props.text).toContain('圣诞')
  })

  it('没有临近节日时回退到星期 / 时段理由', () => {
    const space = createSeedSpace(T0)
    const today = buildTodaySpec(space, T0)

    expect(today.spec.slots.main[0]?.type).toBe('note')
    expect(today.reason.length).toBeGreaterThan(0)
    expect(safeValidateScreenSpec(today.spec).ok).toBe(true)
  })

  it('周末给出周末理由', () => {
    const space = createSeedSpace(T0)
    const saturday = new Date(2026, 2, 14, 12, 0, 0).getTime()
    const today = buildTodaySpec(space, saturday)

    expect(today.reason).toContain('周')
    expect(today.spec.slots.main[0]?.type).toBe('note')
  })
})

function vote(
  id: string,
  authorId: string,
  createdAt: number,
  pollId: string,
  choice: string,
): VoteEvent {
  return {
    id,
    type: 'vote',
    authorId,
    createdAt,
    priority: 'normal',
    visibility: 'space',
    payload: { pollId, choice },
  }
}

describe('投票聚合', () => {
  it('一人一票，后投覆盖前投，并统计我的选择', () => {
    const events = [
      vote('v1', 'm1', 100, 'p1', '面'),
      vote('v2', 'm1', 200, 'p1', '饭'),
      vote('v3', 'm2', 150, 'p1', '面'),
      vote('v4', 'm3', 300, 'p2', '面'),
    ]

    const tally = tallyVotes(events, 'p1', 'm1')
    expect(tally.counts).toEqual({ 面: 1, 饭: 1 })
    expect(tally.total).toBe(2)
    expect(tally.mine).toBe('饭')
  })

  it('没有投票时返回空结果', () => {
    expect(tallyVotes([], 'p1', 'm1')).toEqual({ counts: {}, total: 0, mine: null })
  })
})
