import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  agendaDateLabel,
  agendaPolicy,
  buildDayAgenda,
  buildWeekAgenda,
  formatMinute,
  formatMinuteRange,
  nowMinuteAt,
  shiftDate,
} from '../core/agenda'
import type { AgendaConfig, AgendaEntry } from '../core/agenda'
import { localDateKey } from '../core/dates'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useCalendarEvents } from '../data/client/calendarEvents'
import { agendaManifest } from './agenda/manifest'

interface AgendaWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  now: number
  /** 控制端恒可切日；屏端由 allowPaging 决定。 */
  canPage: boolean
}

const SWIPE_THRESHOLD = 48

export function AgendaWidget(input: AgendaWidgetProps) {
  const parsed = agendaManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="日程配置无效" />
  return <AgendaContent {...input} value={parsed.data} />
}

function AgendaContent({
  value,
  perfTier,
  now,
  canPage,
}: AgendaWidgetProps & { value: AgendaConfig }) {
  const { events, status } = useCalendarEvents()
  const rootRef = useRef<HTMLDivElement>(null)
  const startX = useRef<number | null>(null)
  const [narrow, setNarrow] = useState(false)
  const [offset, setOffset] = useState(0)

  useLayoutEffect(() => {
    const element = rootRef.current
    if (!element) return
    const measure = () => setNarrow(element.clientWidth < 420)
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
  }, [value.date, value.view])

  const today = localDateKey(now)
  const baseDate = value.date || today
  const policy = agendaPolicy(value, perfTier, narrow)
  const step = policy.view === 'week' ? 7 : 1
  const date = shiftDate(baseDate, offset * step)
  const paging = canPage || policy.allowPaging
  const loading = status === 'loading' && events.length === 0
  const failed = status === 'error'

  const move = (delta: number) => {
    if (!paging) return
    setOffset((current) => current + delta)
  }

  if (policy.view === 'week') {
    const week = buildWeekAgenda(events, value, date, perfTier, narrow)
    return (
      <div
        ref={rootRef}
        className="flex h-full w-full min-w-0 flex-col gap-[0.8vh]"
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
        <Header
          title={value.title || agendaDateLabel(date, now)}
          paging={paging}
          onPrev={() => move(-1)}
          onNext={() => move(1)}
        />
        {failed ? <Hint text="日程暂不可用" /> : null}
        <div
          className="grid min-h-0 flex-1 gap-[0.4vw]"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, week.length)}, minmax(0, 1fr))` }}
        >
          {week.map((day, index) => (
            <div key={day.date} className="flex min-w-0 flex-col gap-[0.4vh]">
              <p
                className="truncate text-[var(--muted)]"
                style={{ fontSize: 'calc(2.2 * var(--fsu) * var(--font-scale, 1))' }}
              >
                {index === 0 && day.date === today ? '今天' : day.label}
              </p>
              {day.items.map((item) => (
                <div key={item.id} className="min-w-0">
                  <p
                    className="truncate"
                    style={{ fontSize: 'calc(2.2 * var(--fsu) * var(--font-scale, 1))' }}
                  >
                    {item.title}
                  </p>
                  <p
                    className="truncate text-[var(--muted)]"
                    style={{ fontSize: 'calc(1.8 * var(--fsu) * var(--font-scale, 1))' }}
                  >
                    {item.time}
                  </p>
                </div>
              ))}
              {day.overflow > 0 ? (
                <p
                  className="text-[var(--muted)]"
                  style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}
                >
                  +{day.overflow}
                </p>
              ) : null}
            </div>
          ))}
        </div>
        {week.every((day) => day.items.length === 0) && !failed ? (
          <p
            className="text-[var(--muted)]"
            style={{ fontSize: 'calc(2.4 * var(--fsu) * var(--font-scale, 1))' }}
          >
            {loading ? '正在读取日程' : value.emptyText}
          </p>
        ) : null}
      </div>
    )
  }

  const day = buildDayAgenda(events, value, date, now, perfTier, narrow)
  const groups = groupEntries(day.entries)
  const hours = hourMarks(day.range.startMin, day.range.endMin)
  const nowMinute = day.nowIndex === null ? null : nowMinuteAt(now)
  const nowHour = nowMinute === null ? null : Math.floor(nowMinute / 60) * 60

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
      <Header
        title={value.title || agendaDateLabel(date, now)}
        paging={paging}
        onPrev={() => move(-1)}
        onNext={() => move(1)}
      />

      {value.showAllDay && day.allDay.length > 0 ? (
        <div className="flex min-w-0 flex-wrap gap-[0.6vw]">
          {day.allDay.map((event) => (
            <span
              key={event.id}
              className="min-w-0 truncate rounded-full px-[0.8em] py-[0.2em]"
              style={{
                background: 'var(--surface)',
                fontSize: 'calc(2.2 * var(--fsu) * var(--font-scale, 1))',
              }}
            >
              {event.title}
            </span>
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden">
        {groups.length === 0 && !failed ? (
          <p
            className="pb-[0.6vh] text-[var(--muted)]"
            style={{ fontSize: 'calc(2.3 * var(--fsu) * var(--font-scale, 1))' }}
          >
            {loading ? '正在读取日程' : value.emptyText}
          </p>
        ) : null}
        {failed ? <Hint text="日程暂不可用" /> : null}

        <div className="flex min-h-0 flex-col">
          {hours.map((hour) => {
            const rows = groups.filter((group) => group.startMin >= hour && group.startMin < hour + 60)
            const current = nowHour === hour
            return (
              <div
                key={hour}
                className="flex min-w-0 items-start gap-[1vw]"
                style={{
                  borderTop: current ? '1px solid var(--accent)' : '1px solid var(--border)',
                  paddingBlock: '0.25vh',
                }}
              >
                <span
                  className="shrink-0 tabular-nums"
                  style={{
                    color: current ? 'var(--accent)' : 'var(--muted)',
                    fontSize: 'calc(2 * var(--fsu) * var(--font-scale, 1))',
                    minWidth: '4.6em',
                  }}
                >
                  {current ? '现在' : formatMinute(hour, value.hour12)}
                </span>
                <div className="flex min-w-0 flex-1 gap-[1vw]">
                  {rows.length === 0 ? <span aria-hidden="true" /> : null}
                  {rows.flatMap((group) =>
                    group.rows.map((row) => (
                      <div key={row.event.id} className="min-w-0 flex-1">
                        <p
                          className="truncate"
                          style={{ fontSize: 'calc(2.5 * var(--fsu) * var(--font-scale, 1))' }}
                        >
                          {row.event.title}
                        </p>
                        {value.showTimeRange ? (
                          <p
                            className="truncate text-[var(--muted)]"
                            style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}
                          >
                            {formatMinuteRange(row.event, value)}
                          </p>
                        ) : null}
                      </div>
                    )),
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {day.overflow > 0 ? (
        <p
          className="text-[var(--muted)]"
          style={{ fontSize: 'calc(2.2 * var(--fsu) * var(--font-scale, 1))' }}
        >
          还有 {day.overflow} 项
        </p>
      ) : null}
    </div>
  )
}

function groupEntries(entries: AgendaEntry[]): Array<{ startMin: number; rows: AgendaEntry[] }> {
  const groups: Array<{ startMin: number; rows: AgendaEntry[] }> = []
  for (const entry of entries) {
    const last = groups[groups.length - 1]
    if (last && last.startMin === entry.startMin) last.rows.push(entry)
    else groups.push({ startMin: entry.startMin, rows: [entry] })
  }
  return groups
}

function hourMarks(startMin: number, endMin: number): number[] {
  const start = Math.floor(startMin / 60) * 60
  const marks: number[] = []
  for (let minute = start; minute < endMin && marks.length < 24; minute += 60) {
    marks.push(minute)
  }
  return marks
}

function Header({
  title,
  paging,
  onPrev,
  onNext,
}: {
  title: string
  paging: boolean
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-[1vw]">
      <PageButton label="往前" onClick={onPrev} disabled={!paging} direction="prev" />
      <p
        className="min-w-0 flex-1 truncate text-center font-medium"
        style={{ fontSize: 'calc(2.7 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {title}
      </p>
      <PageButton label="往后" onClick={onNext} disabled={!paging} direction="next" />
    </div>
  )
}

function PageButton({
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
      className="flex size-[2.6em] shrink-0 items-center justify-center rounded-full text-[var(--muted)] disabled:opacity-25"
      style={{ fontSize: 'calc(2.2 * var(--fsu))' }}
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
      style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
