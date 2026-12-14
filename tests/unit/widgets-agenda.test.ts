import { describe, expect, it } from 'vitest'
import {
  agendaDateLabel,
  agendaPolicy,
  buildDayAgenda,
  buildWeekAgenda,
  formatMinute,
  formatMinuteRange,
  resolveAgendaRange,
  shiftDate,
} from '../../src/core/agenda'
import type { AgendaConfig } from '../../src/core/agenda'
import type { CalendarEvent } from '../../src/core/calendar'
import { localDateKey } from '../../src/core/dates'
import { agendaManifest } from '../../src/widgets/agenda/manifest'

const NOW = new Date(2026, 11, 15, 10, 30, 0).getTime()
const TODAY = localDateKey(NOW)
const CONFIG = agendaManifest.props.parse({}) as AgendaConfig

function event(
  id: string,
  date: string,
  startMin?: number,
  endMin?: number,
  title = '事件',
): CalendarEvent {
  return {
    id,
    date,
    title,
    ...(startMin !== undefined && endMin !== undefined ? { startMin, endMin } : {}),
    allDay: startMin === undefined,
    visibility: 'space',
    createdAt: 1,
    updatedAt: 1,
    actorId: 'me',
  }
}

describe('agenda 配置校验', () => {
  it('默认值与 spec 一致', () => {
    expect(CONFIG).toMatchObject({
      view: 'day',
      date: '',
      days: 3,
      range: 'auto',
      showAllDay: true,
      showNowLine: true,
      maxItems: 8,
      hour12: false,
      allowPaging: false,
    })
  })

  it('日期只接受 YYYY-MM-DD 或空字符串', () => {
    expect(agendaManifest.props.safeParse({ date: '2026-12-15' }).success).toBe(true)
    expect(agendaManifest.props.safeParse({ date: '' }).success).toBe(true)
    expect(agendaManifest.props.safeParse({ date: '2026/12/15' }).success).toBe(false)
  })

  it('条数与天数在边界内', () => {
    expect(agendaManifest.props.safeParse({ maxItems: 2 }).success).toBe(false)
    expect(agendaManifest.props.safeParse({ maxItems: 21 }).success).toBe(false)
    expect(agendaManifest.props.safeParse({ days: 0 }).success).toBe(false)
    expect(agendaManifest.props.safeParse({ days: 8 }).success).toBe(false)
    expect(agendaManifest.props.safeParse({ maxItems: 3, days: 7 }).success).toBe(true)
  })

  it('未知字段与超长标题被拒绝', () => {
    expect(agendaManifest.props.safeParse({ className: 'evil' }).success).toBe(false)
    expect(agendaManifest.props.safeParse({ title: 'x'.repeat(13) }).success).toBe(false)
  })
})

describe('agenda 时间轴范围', () => {
  it('workday / full 使用固定区间', () => {
    expect(resolveAgendaRange([], 'workday')).toEqual({ startMin: 420, endMin: 1320 })
    expect(resolveAgendaRange([], 'full')).toEqual({ startMin: 0, endMin: 1440 })
  })

  it('AGD-04：auto 且无日程时 08:00–20:00', () => {
    expect(resolveAgendaRange([], 'auto')).toEqual({ startMin: 480, endMin: 1200 })
    expect(resolveAgendaRange([event('a', TODAY)], 'auto')).toEqual({
      startMin: 480,
      endMin: 1200,
    })
  })

  it('auto 按最早/最晚各留一小时并收敛到 0–1440', () => {
    const range = resolveAgendaRange(
      [event('a', TODAY, 550, 600), event('b', TODAY, 1310, 1400)],
      'auto',
    )
    expect(range.startMin).toBe(480)
    expect(range.endMin).toBe(1440)
  })
})

describe('agenda 日视图', () => {
  it('全天事件独立成区，不进入时间轴', () => {
    const day = buildDayAgenda(
      [event('all', TODAY, undefined, undefined, '交作业'), event('t', TODAY, 600, 660, '开会')],
      CONFIG,
      TODAY,
      NOW,
      'high',
    )
    expect(day.allDay.map((item) => item.id)).toEqual(['all'])
    expect(day.entries.map((item) => item.event.id)).toEqual(['t'])
  })

  it('按开始时间排序并按 maxItems 截断，返回剩余条数', () => {
    const events = Array.from({ length: 10 }, (_, index) =>
      event(`e${index}`, TODAY, 480 + index * 30, 505 + index * 30),
    )
    const day = buildDayAgenda(
      events,
      { ...CONFIG, maxItems: 3 },
      TODAY,
      NOW,
      'high',
    )
    expect(day.entries.map((item) => item.event.id)).toEqual(['e0', 'e1', 'e2'])
    expect(day.overflow).toBe(7)
  })

  it('AGD-02：两条完全重叠并排两列', () => {
    const day = buildDayAgenda(
      [event('a', TODAY, 600, 660), event('b', TODAY, 600, 660)],
      CONFIG,
      TODAY,
      NOW,
      'high',
    )
    expect(day.entries.map((item) => item.lane)).toEqual([0, 1])
    expect(day.overflow).toBe(0)
  })

  it('AGD-03：三条重叠只保留两列，第三条计入 +N', () => {
    const day = buildDayAgenda(
      [event('a', TODAY, 600, 660), event('b', TODAY, 600, 660), event('c', TODAY, 600, 660)],
      CONFIG,
      TODAY,
      NOW,
      'high',
    )
    expect(day.entries).toHaveLength(2)
    expect(day.overflow).toBe(1)
  })

  it('低配强制日视图、最多 5 条且不可切页', () => {
    const policy = agendaPolicy({ ...CONFIG, view: 'week', maxItems: 12, allowPaging: true }, 'low', false)
    expect(policy).toEqual({
      view: 'day',
      maxItems: 5,
      showNowLine: true,
      allowPaging: false,
    })

    const events = Array.from({ length: 8 }, (_, index) =>
      event(`e${index}`, TODAY, 480 + index * 30, 500 + index * 30),
    )
    const day = buildDayAgenda(events, { ...CONFIG, maxItems: 12 }, TODAY, NOW, 'low')
    expect(day.entries).toHaveLength(5)
    expect(day.overflow).toBe(3)
  })

  it('AGD-05：窄屏强制日视图', () => {
    expect(agendaPolicy({ ...CONFIG, view: 'week' }, 'high', true).view).toBe('day')
  })

  it('显示当前时间线位置，非当天不显示', () => {
    const events = [event('a', TODAY, 540, 600), event('b', TODAY, 660, 720)]
    const day = buildDayAgenda(events, CONFIG, TODAY, NOW, 'high')
    expect(day.nowIndex).toBe(1)

    const other = buildDayAgenda(events, CONFIG, '2026-12-16', NOW, 'high')
    expect(other.nowIndex).toBeNull()

    const hidden = buildDayAgenda(events, { ...CONFIG, showNowLine: false }, TODAY, NOW, 'high')
    expect(hidden.nowIndex).toBeNull()
  })
})

describe('agenda 周视图', () => {
  it('按天数展开且每天最多 3 条摘要', () => {
    const events = Array.from({ length: 5 }, (_, index) =>
      event(`e${index}`, TODAY, 480 + index * 30, 500 + index * 30),
    )
    const week = buildWeekAgenda(
      events,
      { ...CONFIG, view: 'week', days: 3 },
      TODAY,
      'high',
      false,
    )
    expect(week).toHaveLength(3)
    expect(week[0]?.items).toHaveLength(3)
    expect(week[0]?.overflow).toBe(2)
    expect(week[1]?.items).toHaveLength(0)
  })
})

describe('agenda 时间文案与日期边界', () => {
  it('24 小时制与 12 小时制格式化', () => {
    expect(formatMinute(0, false)).toBe('00:00')
    expect(formatMinute(570, false)).toBe('09:30')
    expect(formatMinute(1440, false)).toBe('24:00')
    expect(formatMinute(570, true)).toBe('上午 9:30')
    expect(formatMinute(780, true)).toBe('下午 1:00')
    expect(formatMinute(1440, true)).toBe('午夜')
  })

  it('showTimeRange 控制是否输出结束时间', () => {
    const item = event('a', TODAY, 540, 630)
    expect(formatMinuteRange(item, CONFIG)).toBe('09:00–10:30')
    expect(formatMinuteRange(item, { ...CONFIG, showTimeRange: false })).toBe('09:00')
    expect(formatMinuteRange(event('b', TODAY), CONFIG)).toBe('全天')
  })

  it('AGD-07：跨日与跨月切换正确', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDate('2026-12-01', -1)).toBe('2026-11-30')
    expect(agendaDateLabel(TODAY, NOW)).toBe('今天')
    expect(agendaDateLabel('2026-12-16', NOW)).toBe('明天')
    expect(agendaDateLabel('2026-12-20', NOW)).toContain('12 月 20 日')
  })
})
