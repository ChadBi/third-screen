import { describe, expect, it } from 'vitest'
import {
  daysOfMonth,
  eventCounts,
  monthGrid,
  weekdayLabels,
} from '../../src/core/calendar'
import type { CalendarEvent } from '../../src/core/calendar'
import { calendarManifest } from '../../src/widgets/calendar/manifest'

const BASE = {
  firstDayOfWeek: 1 as const,
  showAdjacentDays: true,
  showEventDots: true,
  maxDotsPerDay: 2,
  highlightToday: true,
  today: '2026-12-15',
}

function event(id: string, date: string, title = '事件'): CalendarEvent {
  return {
    id,
    date,
    title,
    allDay: true,
    visibility: 'space',
    createdAt: 1,
    updatedAt: 1,
    actorId: 'me',
  }
}

describe('calendar 配置校验', () => {
  it('month 必须是 YYYY-MM', () => {
    expect(calendarManifest.props.safeParse({ month: '2026-13' }).success).toBe(false)
    expect(calendarManifest.props.safeParse({ month: '2026-1' }).success).toBe(false)
    expect(calendarManifest.props.safeParse({ month: '2026-12' }).success).toBe(true)
  })

  it('maxDotsPerDay 限制在 1–3', () => {
    expect(calendarManifest.props.safeParse({ maxDotsPerDay: 0 }).success).toBe(false)
    expect(calendarManifest.props.safeParse({ maxDotsPerDay: 4 }).success).toBe(false)
    expect(calendarManifest.props.safeParse({ maxDotsPerDay: 3 }).success).toBe(true)
  })

  it('firstDayOfWeek 只接受 0/1', () => {
    expect(calendarManifest.props.safeParse({ firstDayOfWeek: 2 }).success).toBe(false)
    expect(calendarManifest.props.safeParse({ firstDayOfWeek: 0 }).success).toBe(true)
  })
})

describe('calendar 月网格', () => {
  it('固定 6 行 × 7 列', () => {
    const rows = monthGrid(2026, 12, BASE)
    expect(rows).toHaveLength(6)
    expect(rows.every((row) => row.length === 7)).toBe(true)
  })

  it('CAL-01：2028-02 闰年有 29 天', () => {
    expect(daysOfMonth(2028, 2)).toBe(29)
    const rows = monthGrid(2028, 2, BASE)
    const cells = rows.flat()
    expect(cells.some((cell) => cell.date === '2028-02-29' && cell.inMonth)).toBe(true)
    expect(cells.some((cell) => cell.date === '2028-02-30')).toBe(false)
  })

  it('CAL-02：2026-12 与 2027-01 跨年正确', () => {
    const december = monthGrid(2026, 12, BASE).flat()
    expect(december.some((cell) => cell.date === '2027-01-01')).toBe(true)

    const january = monthGrid(2027, 1, BASE).flat()
    expect(january.some((cell) => cell.date === '2027-01-01' && cell.inMonth)).toBe(true)
    expect(january.some((cell) => cell.date === '2026-12-31' && !cell.inMonth)).toBe(true)
  })

  it('CAL-03：周一/周日起始的补位不同', () => {
    const monday = monthGrid(2026, 12, { ...BASE, firstDayOfWeek: 1 }).flat()
    const sunday = monthGrid(2026, 12, { ...BASE, firstDayOfWeek: 0 }).flat()

    expect(monday[0]?.date).toBe('2026-11-30')
    expect(sunday[0]?.date).toBe('2026-11-29')
    expect(weekdayLabels(1)[0]).toBe('一')
    expect(weekdayLabels(0)[0]).toBe('日')
  })

  it('CAL-04：5 个事件 + maxDots=2 显示 2 点与 +', () => {
    const events = Array.from({ length: 5 }, (_, index) => event(`e${index}`, '2026-12-15'))
    const cell = monthGrid(2026, 12, BASE, events)
      .flat()
      .find((item) => item.date === '2026-12-15')

    expect(cell?.eventCount).toBe(5)
    expect(cell?.overflow).toBe(3)
    expect(cell?.isToday).toBe(true)
  })

  it('CAL-08：不显示补位日期时格子留空但仍 6 行', () => {
    const rows = monthGrid(2026, 12, { ...BASE, showAdjacentDays: false })
    expect(rows).toHaveLength(6)
    const adjacent = rows.flat().filter((cell) => !cell.inMonth)
    expect(adjacent.length).toBeGreaterThan(0)
    expect(adjacent.every((cell) => cell.hidden)).toBe(true)
  })

  it('source=none 时不统计事件点', () => {
    const events = [event('a', '2026-12-15')]
    const cell = monthGrid(2026, 12, { ...BASE, showEventDots: false }, events)
      .flat()
      .find((item) => item.date === '2026-12-15')
    expect(cell?.eventCount).toBe(0)
    expect(eventCounts(events).get('2026-12-15')).toBe(1)
  })
})
