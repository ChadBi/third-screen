export interface AiLimits {
  perMinute: number
  perDay: number
}

export const DEFAULT_AI_LIMITS: AiLimits = { perMinute: 20, perDay: 500 }

export type QuotaResult =
  | { ok: true; remainingMinute: number; remainingDay: number }
  | { ok: false; reason: 'minute' | 'day' }

function readPositive(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export function parseAiLimits(env: {
  AI_RATE_PER_MIN?: string
  AI_RATE_PER_DAY?: string
}): AiLimits {
  return {
    perMinute: readPositive(env.AI_RATE_PER_MIN, DEFAULT_AI_LIMITS.perMinute),
    perDay: readPositive(env.AI_RATE_PER_DAY, DEFAULT_AI_LIMITS.perDay),
  }
}

/** 只做纯计算；计数与插入的原子性由 Room 的事务保证。 */
export function checkQuota(usedMinute: number, usedDay: number, limits: AiLimits): QuotaResult {
  if (usedDay >= limits.perDay) return { ok: false, reason: 'day' }
  if (usedMinute >= limits.perMinute) return { ok: false, reason: 'minute' }

  return {
    ok: true,
    remainingMinute: limits.perMinute - usedMinute - 1,
    remainingDay: limits.perDay - usedDay - 1,
  }
}
