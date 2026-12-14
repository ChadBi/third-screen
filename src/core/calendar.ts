import { addDays, dateKey, daysInMonth, isoWeekNumber, weekdayOf } from './dates'

/**
 * M2 日历事件（CalendarEventV2）：日期 + 短标题，可选时间段。
 * 缺省 startMin / endMin 即“全天”，M1 数据不需要重写；agenda 与 calendar
 * 共用这一份事件，不新建第二套日程库。
 */
export interface CalendarEventV2 {
  id: string
  /** YYYY-MM-DD */
  date: string
  title: string
  /** 0–1439；缺省表示全天。 */
  startMin?: number
  /** 1–1440；必须大于 startMin。 */
  endMin?: number
  /** 由 startMin 是否缺省推导，保留字段兼容 M1 数据与同步。 */
  allDay: boolean
  visibility: 'space'
  createdAt: number
  updatedAt: number
  deletedAt?: number
  actorId: string
}

/** M1 名称保留，结构已升级为 V2。 */
export type CalendarEvent = CalendarEventV2

export interface CalendarCell {
  key: string
  date: string
  day: number
  inMonth: boolean
  hidden: boolean
  isToday: boolean
  eventCount: number
  overflow: number
  weekNumber: number
}

export interface MonthGridOptions {
  firstDayOfWeek: 0 | 1
  showAdjacentDays: boolean
  showEventDots: boolean
  maxDotsPerDay: number
  highlightToday: boolean
  today: string
}

export const CALENDAR_GRID_ROWS = 6
export const CALENDAR_GRID_COLS = 7
/** M2 从 12 放宽到 20，旧数据自然满足。 */
export const CALENDAR_TITLE_MAX = 20

export function weekdayLabels(firstDayOfWeek: 0 | 1): string[] {
  const labels = ['日', '一', '二', '三', '四', '五', '六']
  const ordered = firstDayOfWeek === 0 ? labels : [...labels.slice(1), labels[0]]
  return ordered
}

export function eventCounts(events: CalendarEvent[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const event of events) {
    if (event.deletedAt) continue
    counts.set(event.date, (counts.get(event.date) ?? 0) + 1)
  }
  return counts
}

/**
 * 固定 6×7 网格，避免不同月份高度跳变（CAL-08）。
 * 纯日期计算，不遍历 DOM，也便于单测闰年与跨年。
 */
export function monthGrid(
  year: number,
  month: number,
  options: MonthGridOptions,
  events: CalendarEvent[] = [],
): CalendarCell[][] {
  const counts = eventCounts(events)
  const firstWeekday = weekdayOf(year, month, 1)
  const leading = (firstWeekday - options.firstDayOfWeek + 7) % 7
  const firstDay = { year, month, day: 1 }
  const maxDots = Math.min(3, Math.max(1, Math.round(options.maxDotsPerDay)))
  const rows: CalendarCell[][] = []

  for (let row = 0; row < CALENDAR_GRID_ROWS; row += 1) {
    const cells: CalendarCell[] = []
    for (let col = 0; col < CALENDAR_GRID_COLS; col += 1) {
      const offset = row * CALENDAR_GRID_COLS + col - leading
      const parts = addDays(firstDay, offset)
      const key = dateKey(parts.year, parts.month, parts.day)
      const inMonth = parts.year === year && parts.month === month
      const count = options.showEventDots ? (counts.get(key) ?? 0) : 0

      cells.push({
        key,
        date: key,
        day: parts.day,
        inMonth,
        hidden: !inMonth && !options.showAdjacentDays,
        isToday: options.highlightToday && key === options.today,
        eventCount: count,
        overflow: Math.max(0, count - maxDots),
        weekNumber: isoWeekNumber(parts.year, parts.month, parts.day),
      })
    }
    rows.push(cells)
  }

  return rows
}

/** 当月天数的显式工具，供测试与编辑器使用。 */
export function daysOfMonth(year: number, month: number): number {
  return daysInMonth(year, month)
}

export function calendarEventTitle(value: string): string {
  return value.trim().slice(0, CALENDAR_TITLE_MAX)
}

/** 时间段缺一即按全天处理，避免半截数据把日程挤出时间轴。 */
export function isAllDayEvent(event: CalendarEvent): boolean {
  return event.startMin === undefined || event.endMin === undefined
}

/** 时间段合法性：0–1439 / 1–1440 且结束必须晚于开始。 */
export function isValidTimeRange(startMin?: number, endMin?: number): boolean {
  if (startMin === undefined && endMin === undefined) return true
  if (startMin === undefined || endMin === undefined) return false
  if (!Number.isInteger(startMin) || !Number.isInteger(endMin)) return false
  return startMin >= 0 && startMin <= 1439 && endMin >= 1 && endMin <= 1440 && endMin > startMin
}
