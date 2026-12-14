/**
 * 日期纯函数：只做本地日历计算，不依赖 React / DOM。
 * 月份统一用 1–12 表示，避免 `Date` 的 0 基下标泄漏到组件里。
 */

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

export function monthKey(year: number, month: number): string {
  return `${year}-${pad2(month)}`
}

export interface MonthParts {
  year: number
  month: number
}

export interface DateParts extends MonthParts {
  day: number
}

export function parseMonthKey(value: string): MonthParts | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value)
  if (!match) return null
  return { year: Number(match[1]), month: Number(match[2]) }
}

export function parseDateKey(value: string): DateParts | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (day > daysInMonth(year, month)) return null

  return { year, month, day }
}

/** 设备本地日期，屏上「今天」一律以设备时区为准（CAL-06）。 */
export function localDateKey(now: number): string {
  const date = new Date(now)
  return dateKey(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

export function localMonthKey(now: number): string {
  const date = new Date(now)
  return monthKey(date.getFullYear(), date.getMonth() + 1)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** 基于 UTC 的星期几，避免宿主时区影响网格排布。 */
export function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

export function addMonths({ year, month }: MonthParts, delta: number): MonthParts {
  const zeroBased = year * 12 + (month - 1) + delta
  return { year: Math.floor(zeroBased / 12), month: (zeroBased % 12) + 1 }
}

export function addDays(parts: DateParts, delta: number): DateParts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + delta))
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  }
}

export function compareDateKey(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

/** ISO 8601 周数，供日历周数列使用。 */
export function isoWeekNumber(year: number, month: number, day: number): number {
  const date = new Date(Date.UTC(year, month - 1, day))
  const target = new Date(date)
  const weekday = (date.getUTCDay() + 6) % 7
  target.setUTCDate(date.getUTCDate() - weekday + 3)
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4))
  const firstWeekday = (firstThursday.getUTCDay() + 6) % 7
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstWeekday + 3)
  return 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000))
}
