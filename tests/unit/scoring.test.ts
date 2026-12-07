import { describe, expect, it } from 'vitest'
import type { Member, MessageEvent } from '../../src/core/model'
import { scoreEvent } from '../../src/core/scoring'

const MINUTE = 60_000

function createMember(overrides: Partial<Member> = {}): Member {
  return {
    id: 'm1',
    name: '我',
    role: 'owner',
    presence: 'here',
    sharePresence: true,
    fairnessCredit: 0,
    ...overrides,
  }
}

function createMessage(overrides: Partial<MessageEvent> = {}): MessageEvent {
  return {
    id: 'e1',
    type: 'message',
    authorId: 'm1',
    createdAt: 0,
    priority: 'normal',
    visibility: 'space',
    payload: { text: '测试留言' },
    ...overrides,
  }
}

describe('冲突评分', () => {
  it('紧急留言起点约 80 分', () => {
    const score = scoreEvent(createMessage({ priority: 'urgent' }), createMember(), 0)

    expect(score.total).toBeGreaterThan(79)
    expect(score.total).toBeLessThan(81)
  })

  it('紧急项 15 分钟后让位给普通项', () => {
    const now = 16 * MINUTE
    const urgent = scoreEvent(createMessage({ priority: 'urgent' }), createMember(), now)
    const normal = scoreEvent(createMessage({ priority: 'normal' }), createMember(), now)

    expect(urgent.total).toBeLessThan(normal.total)
  })

  it('公平分提高长期未上屏成员的权重', () => {
    const fresh = scoreEvent(createMessage(), createMember({ fairnessCredit: 0 }), 0)
    const waiting = scoreEvent(createMessage(), createMember({ fairnessCredit: 20 }), 0)

    expect(waiting.total - fresh.total).toBeCloseTo(3, 5)
  })
})
