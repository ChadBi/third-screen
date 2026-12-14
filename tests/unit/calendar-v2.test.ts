import { describe, expect, it } from 'vitest'
import {
  CALENDAR_TITLE_MAX,
  calendarEventTitle,
  isAllDayEvent,
  isValidTimeRange,
} from '../../src/core/calendar'
import type { CalendarEvent } from '../../src/core/calendar'
import {
  bootstrapSyncState,
  changedCalendarFields,
  entityKey,
  projectCalendarEvent,
  syncOpSchema,
} from '../../src/core/sync'
import type { FieldMap, SyncFieldValue } from '../../src/core/sync'

function fv(value: SyncFieldValue, l = 1, t = 1_000, a = 'dev-a') {
  return { l, t, a, v: value }
}

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'cal_1',
    date: '2026-12-15',
    title: '交作业',
    allDay: true,
    visibility: 'space',
    createdAt: 1_000,
    updatedAt: 1_000,
    actorId: 'dev-a',
    ...overrides,
  }
}

describe('CalendarEventV2 迁移', () => {
  it('缺省 startMin/endMin 即全天，旧数据不需要重写', () => {
    const legacy = event()
    expect(isAllDayEvent(legacy)).toBe(true)
    expect(legacy.startMin).toBeUndefined()
  })

  it('时间段合法性：0–1439 / 1–1440 且结束晚于开始', () => {
    expect(isValidTimeRange(undefined, undefined)).toBe(true)
    expect(isValidTimeRange(0, 1440)).toBe(true)
    expect(isValidTimeRange(600, 660)).toBe(true)
    expect(isValidTimeRange(600, 600)).toBe(false)
    expect(isValidTimeRange(undefined, 660)).toBe(false)
    expect(isValidTimeRange(600, undefined)).toBe(false)
    expect(isValidTimeRange(-1, 60)).toBe(false)
    expect(isValidTimeRange(600, 1441)).toBe(false)
    expect(isValidTimeRange(600.5, 660)).toBe(false)
  })

  it('标题上限从 12 放宽到 20', () => {
    expect(CALENDAR_TITLE_MAX).toBe(20)
    expect(calendarEventTitle('x'.repeat(30))).toHaveLength(20)
    expect(calendarEventTitle('  开 会  ')).toBe('开 会')
  })
})

describe('CalendarEventV2 同步字段', () => {
  it('旧事件同步时保留 allDay，不伪造时间段', () => {
    const state = bootstrapSyncState([], [event()])
    const entity = state.entities[entityKey('calendar', 'cal_1')]
    expect(entity?.fields.allDay?.v).toBe(true)
    expect(entity?.fields.startMin).toBeUndefined()
    expect(projectCalendarEvent(entity!)?.allDay).toBe(true)
  })

  it('时间段事件接受 startMin/endMin 并通过 payload 校验', () => {
    const fields: FieldMap = {
      date: fv('2026-12-15'),
      title: fv('开会'),
      startMin: fv(540),
      endMin: fv(630),
      allDay: fv(false),
      visibility: fv('space'),
      createdAt: fv(1_000),
    }
    const result = syncOpSchema.safeParse({
      id: 'op-cal-1',
      domain: 'calendar',
      entityId: 'cal_1',
      fields,
    })
    expect(result.success).toBe(true)

    const projected = projectCalendarEvent({
      domain: 'calendar',
      id: 'cal_1',
      fields,
    })
    expect(projected).toMatchObject({
      startMin: 540,
      endMin: 630,
      allDay: false,
    })
  })

  it('allDay=true 时忽略残留时间段（支持清空时间）', () => {
    const projected = projectCalendarEvent({
      domain: 'calendar',
      id: 'cal_1',
      fields: {
        date: fv('2026-12-15'),
        title: fv('交作业'),
        startMin: fv(540),
        endMin: fv(630),
        allDay: fv(true),
        createdAt: fv(1_000),
      },
    })
    expect(projected?.allDay).toBe(true)
    expect(projected?.startMin).toBeUndefined()
    expect(projected?.endMin).toBeUndefined()
  })

  it('拒绝越界或非整数的时间字段', () => {
    const base = {
      id: 'op-cal-2',
      domain: 'calendar',
      entityId: 'cal_1',
      fields: {
        date: fv('2026-12-15'),
        title: fv('开会'),
      },
    }
    expect(syncOpSchema.safeParse({ ...base, fields: { ...base.fields, startMin: fv(1440) } }).success).toBe(
      false,
    )
    expect(syncOpSchema.safeParse({ ...base, fields: { ...base.fields, endMin: fv(0) } }).success).toBe(false)
    expect(
      syncOpSchema.safeParse({ ...base, fields: { ...base.fields, startMin: fv(600.5) } }).success,
    ).toBe(false)
  })

  it('只同步真正变化的时间字段', () => {
    const timed = event({ startMin: 540, endMin: 630, allDay: false })
    const changed = changedCalendarFields(null, timed)
    expect(changed).toMatchObject({ startMin: 540, endMin: 630, allDay: false })

    const allDay = event()
    expect(changedCalendarFields(null, allDay)).toMatchObject({ allDay: true })
    expect(changedCalendarFields(null, allDay).startMin).toBeUndefined()
  })
})
