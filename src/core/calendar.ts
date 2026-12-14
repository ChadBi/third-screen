import { addDays, dateKey, daysInMonth, isoWeekNumber, weekdayOf } from './dates'

/** M1 日历事件：全天、仅日期 + 短标题（D043 文本元数据）。 */
export interface CalendarEvent {
  id: string
  /** YYYY-MM-DD */
  date: string
  title: string
  allDay: true
  visibility: 'space'
  createdAt: number
  updatedAt: number
  deletedAt?: number
  actorId: string
}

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
export const CALENDAR_TITLE_MAX = 12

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
