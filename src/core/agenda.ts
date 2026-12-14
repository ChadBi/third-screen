import { isAllDayEvent } from './calendar'
import type { CalendarEvent } from './calendar'
import { addDays, parseDateKey, weekdayOf } from './dates'
import type { PerfTier } from './spec/types'

/**
 * agenda 的纯计算层：只处理“某天有哪些日程、怎么分列、超了几条”，
 * 不依赖 React / DOM；屏端与控制端共用同一份结果，方便单测边界用例。
 */
export interface AgendaConfig {
  view: 'day' | 'week'
  date: string
  days: number
  range: 'auto' | 'workday' | 'full'
  showAllDay: boolean
  showNowLine: boolean
  maxItems: number
  hour12: boolean
  showTimeRange: boolean
  title: string
  allowPaging: boolean
  emptyText: string
}

export interface AgendaRange {
  startMin: number
  endMin: number
}

export interface AgendaEntry {
  event: CalendarEvent
  startMin: number
  endMin: number
  /** 0 / 1 两列；第 3 个重叠起不再单独展示。 */
  lane: 0 | 1
}

export interface DayAgenda {
  date: string
  allDay: CalendarEvent[]
  entries: AgendaEntry[]
  range: AgendaRange
  overflow: number
  /** 当前时间线插入位置（entries 下标）；null 表示不显示。 */
  nowIndex: number | null
}

export interface WeekDayAgenda {
  date: string
  label: string
  allDayCount: number
  items: Array<{ id: string; title: string; time: string }>
  overflow: number
}

export interface AgendaPolicy {
  view: 'day' | 'week'
  maxItems: number
  showNowLine: boolean
  allowPaging: boolean
}

const WORKDAY_START = 7 * 60
const WORKDAY_END = 22 * 60
const AUTO_EMPTY_START = 8 * 60
const AUTO_EMPTY_END = 20 * 60
const LOW_VISIBLE = 5

export function agendaPolicy(config: AgendaConfig, perfTier: PerfTier, narrow: boolean): AgendaPolicy {
  const low = perfTier === 'low'
  const view: 'day' | 'week' = low || narrow ? 'day' : config.view
  return {
    view,
    maxItems: low ? Math.min(LOW_VISIBLE, config.maxItems) : config.maxItems,
    showNowLine: config.showNowLine,
    allowPaging: !low && config.allowPaging,
  }
}

/** 时间轴区间：auto 按事件最早/最晚各留 1 小时，无事件时 08:00–20:00。 */
export function resolveAgendaRange(events: CalendarEvent[], mode: AgendaConfig['range']): AgendaRange {
  if (mode === 'workday') return { startMin: WORKDAY_START, endMin: WORKDAY_END }
  if (mode === 'full') return { startMin: 0, endMin: 1440 }

  const timed = events.filter((event) => !isAllDayEvent(event) && !event.deletedAt)
  if (timed.length === 0) return { startMin: AUTO_EMPTY_START, endMin: AUTO_EMPTY_END }

  let earliest = 1440
  let latest = 0
  for (const event of timed) {
    if (event.startMin === undefined || event.endMin === undefined) continue
    earliest = Math.min(earliest, event.startMin)
    latest = Math.max(latest, event.endMin)
  }
  if (earliest >= latest) return { startMin: AUTO_EMPTY_START, endMin: AUTO_EMPTY_END }

  const startMin = Math.max(0, Math.floor(earliest / 60) * 60 - 60)
  const endMin = Math.min(1440, Math.ceil(latest / 60) * 60 + 60)
  return { startMin, endMin: Math.max(startMin + 60, endMin) }
}

export function eventsOnDate(events: CalendarEvent[], date: string): CalendarEvent[] {
  return events.filter((event) => !event.deletedAt && event.date === date)
}

function timedEvents(events: CalendarEvent[]): AgendaEntry[] {
  const rows: AgendaEntry[] = events
    .filter(
      (event) =>
        !isAllDayEvent(event) &&
        event.startMin !== undefined &&
        event.endMin !== undefined &&
        event.endMin > event.startMin,
    )
    .map((event) => ({
      event,
      startMin: event.startMin as number,
      endMin: event.endMin as number,
      lane: 0 as const,
    }))
    .sort(
      (left, right) =>
        left.startMin - right.startMin ||
        right.endMin - left.endMin ||
        left.event.createdAt - right.event.createdAt,
    )

  const laneEnd = [-1, -1]
  const visible: AgendaEntry[] = []
  for (const row of rows) {
    const free = laneEnd.findIndex((end) => end <= row.startMin)
    if (free === -1) continue
    laneEnd[free] = row.endMin
    visible.push({ ...row, lane: free === 0 ? 0 : 1 })
  }
  return visible
}

export function nowMinuteAt(now: number): number {
  const date = new Date(now)
  return date.getHours() * 60 + date.getMinutes()
}

/**
 * 日视图：全天事件独立成区，时间段事件按开始时间排序、最多两列。
 * 超过 maxItems 时返回剩余条数，由渲染层显示“还有 N 项”。
 */
export function buildDayAgenda(
  events: CalendarEvent[],
  config: AgendaConfig,
  date: string,
  now: number,
  perfTier: PerfTier,
  narrow = false,
): DayAgenda {
  const policy = agendaPolicy(config, perfTier, narrow)
  const dayEvents = eventsOnDate(events, date)
  const allDay = dayEvents.filter(isAllDayEvent)
  const visibleTimed = timedEvents(dayEvents)
  const hiddenByLane = dayEvents.filter(
    (event) => !isAllDayEvent(event) && event.endMin !== undefined && event.startMin !== undefined,
  ).length - visibleTimed.length

  const allDayShown = config.showAllDay ? allDay.slice(0, policy.maxItems) : []
  const remainingForTimed = Math.max(0, policy.maxItems - allDayShown.length)
  const timedShown = visibleTimed.slice(0, remainingForTimed)
  const range = resolveAgendaRange(dayEvents, config.range)

  const total = (config.showAllDay ? allDay.length : 0) + visibleTimed.length + Math.max(0, hiddenByLane)
  const shown = allDayShown.length + timedShown.length
  const overflow = Math.max(0, total - shown)

  let nowIndex: number | null = null
  if (policy.showNowLine && date === localDate(now) && isWithinRange(nowMinuteAt(now), range)) {
    const minute = nowMinuteAt(now)
    nowIndex = timedShown.findIndex((row) => row.startMin > minute)
    if (nowIndex === -1) nowIndex = timedShown.length
  }

  return {
    date,
    allDay: allDayShown,
    entries: timedShown,
    range,
    overflow,
    nowIndex,
  }
}

function localDate(now: number): string {
  const value = new Date(now)
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
    value.getDate(),
  ).padStart(2, '0')}`
}

function isWithinRange(minute: number, range: AgendaRange): boolean {
  return minute >= range.startMin && minute <= range.endMin
}

/** 周视图：每天最多 3 条摘要，总数仍受 maxItems 约束。 */
export function buildWeekAgenda(
  events: CalendarEvent[],
  config: AgendaConfig,
  startDate: string,
  perfTier: PerfTier,
  narrow = false,
): WeekDayAgenda[] {
  const policy = agendaPolicy(config, perfTier, narrow)
  const parts = parseDateKey(startDate)
  if (!parts) return []

  const days = policy.view === 'week' ? Math.min(7, Math.max(1, config.days)) : 1
  const rows: WeekDayAgenda[] = []
  let remaining = policy.maxItems

  for (let index = 0; index < days; index += 1) {
    const current = addDays(parts, index)
    const date = `${current.year}-${String(current.month).padStart(2, '0')}-${String(current.day).padStart(2, '0')}`
    const dayEvents = eventsOnDate(events, date)
    const allDayCount = dayEvents.filter(isAllDayEvent).length
    const candidates = (config.showAllDay ? dayEvents : dayEvents.filter((event) => !isAllDayEvent(event))).sort(
      compareEvents,
    )

    const items: WeekDayAgenda['items'] = []
    for (const event of candidates) {
      if (items.length >= 3 || remaining <= 0) break
      items.push({
        id: event.id,
        title: event.title,
        time: isAllDayEvent(event) ? '全天' : formatMinuteRange(event, config),
      })
      remaining -= 1
    }
    rows.push({
      date,
      label: `${current.month}/${current.day}`,
      allDayCount,
      items,
      overflow: Math.max(0, candidates.length - items.length),
    })
  }

  return rows
}

function compareEvents(left: CalendarEvent, right: CalendarEvent): number {
  const leftStart = isAllDayEvent(left) ? -1 : (left.startMin ?? 0)
  const rightStart = isAllDayEvent(right) ? -1 : (right.startMin ?? 0)
  if (leftStart !== rightStart) return leftStart - rightStart
  return left.createdAt - right.createdAt
}

export function padMinute(value: number): string {
  return String(value).padStart(2, '0')
}

/** 1440 表示当天结束；12 小时制下用“午夜”避免 0:00 的歧义。 */
export function formatMinute(minute: number, hour12: boolean): string {
  const safe = Math.max(0, Math.min(1440, Math.round(minute)))
  if (safe === 1440) return hour12 ? '午夜' : '24:00'
  const hour = Math.floor(safe / 60)
  const rest = safe % 60
  if (!hour12) return `${padMinute(hour)}:${padMinute(rest)}`
  const suffix = hour < 12 ? '上午' : '下午'
  return `${suffix} ${hour % 12 === 0 ? 12 : hour % 12}:${padMinute(rest)}`
}

export function formatMinuteRange(event: CalendarEvent, config: AgendaConfig): string {
  if (event.startMin === undefined) return '全天'
  const start = formatMinute(event.startMin, config.hour12)
  if (!config.showTimeRange || event.endMin === undefined) return start
  return `${start}–${formatMinute(event.endMin, config.hour12)}`
}

export function agendaDateLabel(date: string, now: number): string {
  const today = localDate(now)
  if (date === today) return '今天'
  const parts = parseDateKey(date)
  if (!parts) return date
  const todayParts = parseDateKey(today)
  if (todayParts) {
    const tomorrow = addDays(todayParts, 1)
    if (
      parts.year === tomorrow.year &&
      parts.month === tomorrow.month &&
      parts.day === tomorrow.day
    ) {
      return '明天'
    }
  }
  const weekday = ['日', '一', '二', '三', '四', '五', '六'][weekdayOf(parts.year, parts.month, parts.day)]
  return `${parts.month} 月 ${parts.day} 日 · 周${weekday}`
}

/** 屏端切日只影响本地浏览，不写文档（allowPaging 才生效）。 */
export function shiftDate(date: string, delta: number): string {
  const parts = parseDateKey(date)
  if (!parts) return date
  const next = addDays(parts, delta)
  return `${next.year}-${String(next.month).padStart(2, '0')}-${String(next.day).padStart(2, '0')}`
}
