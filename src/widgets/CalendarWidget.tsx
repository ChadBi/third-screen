import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addMonths, localDateKey, localMonthKey, parseMonthKey } from '../core/dates'
import { monthGrid, weekdayLabels } from '../core/calendar'
import type { CalendarCell } from '../core/calendar'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useCalendarEvents } from '../data/client/calendarEvents'
import { calendarManifest } from './calendar/manifest'
import type { CalendarConfig } from './calendar/manifest'

interface CalendarWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  canPage: boolean
  now: number
}

const SWIPE_THRESHOLD = 48

export function CalendarWidget(input: CalendarWidgetProps) {
  const parsed = calendarManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="日历配置无效" />
  return <CalendarContent {...input} value={parsed.data} />
}

function CalendarContent({
  value,
  canPage,
  now,
}: CalendarWidgetProps & { value: CalendarConfig }) {
  const { events, status } = useCalendarEvents()
  const today = localDateKey(now)
  const base = value.month ? parseMonthKey(value.month) : parseMonthKey(localMonthKey(now))
  const [offset, setOffset] = useState(0)
  const startX = useRef<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)

  useLayoutEffect(() => {
    const element = rootRef.current
    if (!element) return
    const measure = () => setCompact(element.clientHeight < 360)
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    setOffset(0)
  }, [value.month])

  if (!base) return <Hint text="月份格式应为 YYYY-MM" />

  const shown = addMonths(base, offset)
  const rows = monthGrid(
    shown.year,
    shown.month,
    {
      firstDayOfWeek: value.firstDayOfWeek,
      showAdjacentDays: value.showAdjacentDays,
      showEventDots: value.source === 'events' && status !== 'error',
      maxDotsPerDay: value.maxDotsPerDay,
      highlightToday: value.highlightToday,
      today,
    },
    value.source === 'events' ? events : [],
  )

  const weekdays = weekdayLabels(value.firstDayOfWeek)
  const columns = value.showWeekNumbers ? 'repeat(8, minmax(0, 1fr))' : 'repeat(7, minmax(0, 1fr))'
  const paging = canPage || value.allowPaging
  const monthLabel = `${shown.year} 年 ${shown.month} 月`

  const move = (delta: number) => {
    if (!paging) return
    setOffset((current) => current + delta)
  }

  return (
    <div
      ref={rootRef}
      className="flex h-full w-full min-w-0 flex-col gap-[0.6vh]"
      onTouchStart={(event) => {
        startX.current = event.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(event) => {
        const start = startX.current
        startX.current = null
        if (start === null || !paging) return
        const end = event.changedTouches[0]?.clientX ?? start
        if (Math.abs(end - start) < SWIPE_THRESHOLD) return
        move(end < start ? 1 : -1)
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <MonthButton label="上个月" onClick={() => move(-1)} disabled={!paging} direction="prev" />
        <p
          className="truncate font-medium"
          style={{ fontSize: 'calc(3 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {monthLabel}
        </p>
        <MonthButton label="下个月" onClick={() => move(1)} disabled={!paging} direction="next" />
      </div>

      {value.weekdayFormat === 'short' ? (
        <div className="grid" style={{ gridTemplateColumns: columns }}>
          {value.showWeekNumbers ? <WeekLabel text="周" /> : null}
          {weekdays.map((weekday) => (
            <WeekLabel key={weekday} text={weekday} />
          ))}
        </div>
      ) : null}

      <div
        className="grid min-h-0 flex-1"
        style={{ gridTemplateColumns: columns, gridTemplateRows: 'repeat(6, minmax(0, 1fr))' }}
      >
        {rows.map((row) => {
          const first = row[0]
          return [
            value.showWeekNumbers && first ? (
              <div
                key={`w-${first.key}`}
                className="flex items-center justify-center text-[var(--muted)]"
                style={{ fontSize: 'calc(2.4 * var(--fsu))' }}
              >
                {first.weekNumber}
              </div>
            ) : null,
            ...row.map((cell) => (
              <DayCell
                key={cell.key}
                cell={cell}
                showWeekNumbers={value.showWeekNumbers}
                compact={compact}
              />
            )),
          ]
        })}
      </div>
    </div>
  )
}

function WeekLabel({ text }: { text: string }) {
  return (
    <div
      className="flex items-center justify-center text-[var(--muted)]"
      style={{ fontSize: 'calc(2.5 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </div>
  )
}

function DayCell({
  cell,
  showWeekNumbers,
  compact,
}: {
  cell: CalendarCell
  showWeekNumbers: boolean
  compact: boolean
}) {
  if (cell.hidden) {
    return <div key={cell.key} aria-hidden="true" />
  }

  return (
    <div
      key={cell.key}
      className="flex min-w-0 flex-col items-center justify-center gap-[0.3vh] rounded-[0.3em] px-[2%]"
      data-today={cell.isToday ? 'true' : 'false'}
      style={{
        background: cell.isToday ? 'var(--accent)' : 'transparent',
        color: cell.isToday ? 'var(--bg)' : cell.inMonth ? 'var(--text)' : 'var(--muted)',
        opacity: cell.inMonth ? 1 : 0.55,
      }}
    >
      <span
        className="leading-none"
        style={{
          fontSize: `calc(${compact ? 2.45 : showWeekNumbers ? 2.9 : 3.2} * var(--fsu) * var(--font-scale, 1))`,
        }}
      >
        {cell.day}
      </span>

      {cell.isToday && !compact ? (
        <span className="leading-none" style={{ fontSize: 'calc(1.9 * var(--fsu))' }}>
          今天
        </span>
      ) : null}

      {cell.eventCount > 0 && !compact ? (
        <span className="flex items-center gap-[0.4em]" aria-label={`${cell.eventCount} 个事件`}>
          {Array.from({ length: Math.min(3, cell.eventCount - cell.overflow) }).map(
            (_, index) => (
              <span
                key={index}
                className="block size-[0.5em] rounded-full"
                style={{ background: cell.isToday ? 'var(--bg)' : 'var(--accent)' }}
              />
            ),
          )}
          {cell.overflow > 0 ? (
            <span style={{ fontSize: 'calc(1.8 * var(--fsu))' }}>+</span>
          ) : null}
        </span>
      ) : null}
    </div>
  )
}

function MonthButton({
  label,
  onClick,
  disabled,
  direction,
}: {
  label: string
  onClick: () => void
  disabled: boolean
  direction: 'prev' | 'next'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex size-[2.6em] shrink-0 items-center justify-center rounded-full text-[var(--muted)] disabled:opacity-30"
      style={{ fontSize: 'calc(2.4 * var(--fsu))' }}
    >
      <svg viewBox="0 0 16 16" className="size-[1em]" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d={direction === 'prev' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} />
      </svg>
    </button>
  )
}

function Hint({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
