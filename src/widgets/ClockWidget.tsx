import { useEffect } from 'react'
import {
  formatClockDate,
  formatClockTime,
  resolveClockFormat,
  safeTimeZone,
  weekdayLabel,
  zonedParts,
} from '../core/clock'
import { logError } from '../platform/logger'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { clockManifest } from './clock/manifest'
import type { ClockConfig } from './clock/manifest'

const TIME_SCALE: Record<SizeClass, number> = { sm: 4.4, md: 6.4, lg: 9.2, hero: 12 }
const SECONDARY_SCALE: Record<SizeClass, number> = { sm: 2.6, md: 3.1, lg: 3.8, hero: 4.6 }

interface ClockWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  now: number
  perfTier: PerfTier
  silent: boolean
}

export function ClockWidget(input: ClockWidgetProps) {
  const parsed = clockManifest.props.safeParse(input.props)
  if (!parsed.success) return <Placeholder text="时钟配置无效" />
  return <ClockContent {...input} value={parsed.data} />
}

function ClockContent({
  value,
  size,
  role,
  now,
  perfTier,
  silent,
}: ClockWidgetProps & { value: ClockConfig }) {
  const effectiveSize: SizeClass = size ?? (role === 'ticker' || role === 'footer' ? 'sm' : 'md')
  const compact = effectiveSize === 'sm' || role === 'ticker' || role === 'footer'
  const longWeekday = effectiveSize === 'lg' || effectiveSize === 'hero'
  const format = resolveClockFormat(value.format, perfTier === 'low')
  const timeZone = safeTimeZone(value.timeZone)
  const parts = zonedParts(now, timeZone)
  const time = formatClockTime(parts, format, value.hour12)
  const date = value.showDate && !silent ? formatClockDate(parts, value.dateFormat, compact) : ''
  const weekday =
    value.showWeekday && !silent ? weekdayLabel(parts.weekday, longWeekday) : ''
  const label = silent ? '' : value.label
  const emphasizeDate = value.emphasize === 'date'
  const timeScale = TIME_SCALE[effectiveSize]
  const secondaryScale = SECONDARY_SCALE[effectiveSize]
  const timeFont = emphasizeDate ? timeScale * 0.58 : timeScale
  const secondaryFont = emphasizeDate ? Math.max(secondaryScale, timeScale * 0.52) : secondaryScale

  useEffect(() => {
    if (value.timeZone && !timeZone) {
      logError('clock.bad_timezone', new Error(`非法时区：${value.timeZone}`))
    }
  }, [timeZone, value.timeZone])

  const primarySize = timeFont
  const secondarySize = secondaryFont

  return (
    <div className="flex h-full w-full min-w-0 flex-col justify-center">
      {label ? (
        <span
          className="truncate text-[var(--muted)]"
          style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {label}
        </span>
      ) : null}

      <div
        className="flex min-w-0 flex-wrap items-baseline gap-x-[1.4vw] gap-y-[0.4vw]"
        data-emphasize={value.emphasize}
      >
        <span
          className="font-light tracking-[-0.04em]"
          style={{
            fontSize: `calc(${primarySize} * var(--fsu) * var(--font-scale, 1))`,
            lineHeight: 1,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {time.time}
          {time.period ? (
            <span
              className="ml-[0.4vw] text-[var(--muted)]"
              style={{ fontSize: `calc(${primarySize * 0.28} * var(--fsu))` }}
            >
              {time.period}
            </span>
          ) : null}
        </span>

        {date || weekday ? (
          <span
            className="min-w-0 truncate text-[var(--muted)]"
            style={{
              fontSize: `calc(${secondarySize} * var(--fsu) * var(--font-scale, 1))`,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {[date, weekday].filter(Boolean).join(' · ')}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function Placeholder({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
