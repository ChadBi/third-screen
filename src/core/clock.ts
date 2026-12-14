/**
 * 时钟纯函数：时区、格式、跨日与分钟边界。
 * 组件只负责排版，所有时间换算都在这里完成，便于单测。
 */

export type ClockFormat = 'auto' | 'HH:mm' | 'HH:mm:ss'
export type ClockDateFormat = 'auto' | 'M月D日' | 'MM-DD' | 'YYYY-MM-DD' | 'none'
export type ClockEmphasis = 'time' | 'date'

export const CLOCK_WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const
export const CLOCK_WEEKDAY_LONG = [
  '星期日',
  '星期一',
  '星期二',
  '星期三',
  '星期四',
  '星期五',
  '星期六',
] as const

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

export interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  weekday: number
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0)
    return true
  } catch {
    return false
  }
}

/** CLK-02：非法时区静默回退设备时区，不抛错、不空屏。 */
export function safeTimeZone(timeZone?: string): string | undefined {
  if (!timeZone) return undefined
  return isValidTimeZone(timeZone) ? timeZone : undefined
}

export function zonedParts(now: number, timeZone?: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    ...(safeTimeZone(timeZone) ? { timeZone } : {}),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  })

  const values: Record<string, string> = {}
  for (const part of formatter.formatToParts(new Date(now))) {
    if (part.type !== 'literal') values[part.type] = part.value
  }

  const hour = Number(values.hour ?? 0)
  return {
    year: Number(values.year ?? 1970),
    month: Number(values.month ?? 1),
    day: Number(values.day ?? 1),
    hour: hour === 24 ? 0 : hour,
    minute: Number(values.minute ?? 0),
    second: Number(values.second ?? 0),
    weekday: WEEKDAY_INDEX[values.weekday ?? 'Thu'] ?? 4,
  }
}

/** 低配与默认 auto 都固定分钟刷新；只有显式 HH:mm:ss 才允许秒。 */
export function resolveClockFormat(format: ClockFormat, lowTier: boolean): 'HH:mm' | 'HH:mm:ss' {
  if (lowTier) return 'HH:mm'
  return format === 'HH:mm:ss' ? 'HH:mm:ss' : 'HH:mm'
}

export interface ClockTime {
  time: string
  period: '' | 'AM' | 'PM'
}

export function formatClockTime(parts: ZonedParts, format: 'HH:mm' | 'HH:mm:ss', hour12: boolean): ClockTime {
  const minute = String(parts.minute).padStart(2, '0')
  const second = String(parts.second).padStart(2, '0')

  if (!hour12) {
    const hour = String(parts.hour).padStart(2, '0')
    return {
      time: format === 'HH:mm:ss' ? `${hour}:${minute}:${second}` : `${hour}:${minute}`,
      period: '',
    }
  }

  const hour = String(parts.hour % 12 || 12).padStart(2, '0')
  return {
    time: format === 'HH:mm:ss' ? `${hour}:${minute}:${second}` : `${hour}:${minute}`,
    period: parts.hour < 12 ? 'AM' : 'PM',
  }
}

export function weekdayLabel(weekday: number, long: boolean): string {
  const labels = long ? CLOCK_WEEKDAY_LONG : CLOCK_WEEKDAY_SHORT
  return labels[((weekday % 7) + 7) % 7]
}

/** `auto`：compact 用 MM-DD，其余用 M月D日。 */
export function formatClockDate(
  parts: Pick<ZonedParts, 'year' | 'month' | 'day'>,
  format: ClockDateFormat,
  compact: boolean,
): string {
  const resolved = format === 'auto' ? (compact ? 'MM-DD' : 'M月D日') : format

  switch (resolved) {
    case 'none':
      return ''
    case 'MM-DD':
      return `${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
    case 'YYYY-MM-DD':
      return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
    case 'M月D日':
      return `${parts.month}月${parts.day}日`
    default:
      return ''
  }
}

/** 下一次分钟边界的毫秒数；用于中央时钟避免 15 秒轮询。 */
export function msUntilNextMinute(now: number): number {
  const remainder = now % 60_000
  return remainder === 0 ? 60_000 : 60_000 - remainder
}

export function clockRefreshDelay(now: number, seconds: boolean): number {
  return seconds ? 1_000 : msUntilNextMinute(now)
}
