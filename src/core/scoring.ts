import type { Member, SpaceEvent } from './model'

/**
 * 冲突评分，见 docs/PRODUCT.md 第 9 节：
 * score = 0.5 × priority + 0.3 × urgency + 0.15 × fairness + 0.05 × recency
 */

const PRIORITY_BASE = {
  urgent: 100,
  normal: 50,
  ambient: 10,
} as const

const URGENCY_DECAY_PER_MINUTE = 6
const URGENT_LIFETIME_MINUTES = 100 / URGENCY_DECAY_PER_MINUTE
const RECENCY_DECAY_PER_MINUTE = 0.1

export interface ScoreBreakdown {
  priority: number
  urgency: number
  fairness: number
  recency: number
  total: number
}

export interface RankedEvent {
  event: SpaceEvent
  score: ScoreBreakdown
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function scoreEvent(event: SpaceEvent, author: Member | undefined, now: number): ScoreBreakdown {
  const minutes = Math.max(0, (now - event.createdAt) / 60_000)
  const urgentDecay = clamp(100 - minutes * URGENCY_DECAY_PER_MINUTE, 0, 100)

  const priority = event.priority === 'urgent' ? urgentDecay : PRIORITY_BASE[event.priority]
  const urgency =
    event.priority === 'urgent' ? urgentDecay : event.priority === 'normal' ? 20 : 0
  const fairness = clamp(author?.fairnessCredit ?? 0, 0, 20)
  const recency = clamp(10 - minutes * RECENCY_DECAY_PER_MINUTE, 0, 10)

  return {
    priority,
    urgency,
    fairness,
    recency,
    total: 0.5 * priority + 0.3 * urgency + 0.15 * fairness + 0.05 * recency,
  }
}

export function rankEvents(events: SpaceEvent[], members: Member[], now: number): RankedEvent[] {
  const memberIndex = new Map(members.map((member) => [member.id, member]))

  return events
    .map((event) => ({
      event,
      score: scoreEvent(event, memberIndex.get(event.authorId), now),
    }))
    .sort((a, b) => b.score.total - a.score.total)
}

export const SCORING_RULES = {
  priorityBase: PRIORITY_BASE,
  urgencyDecayPerMinute: URGENCY_DECAY_PER_MINUTE,
  urgentLifetimeMinutes: URGENT_LIFETIME_MINUTES,
  recencyDecayPerMinute: RECENCY_DECAY_PER_MINUTE,
} as const
