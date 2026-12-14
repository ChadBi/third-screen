import { localDateKey } from '../core/dates'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import {
  formatTemperature,
  formatTemperatureRange,
  weatherCondition,
  weatherUpdatedLabel,
  weatherView,
} from '../core/weather'
import type { WeatherCacheState, WeatherIcon, WeatherPayload } from '../core/weather'
import { weatherCacheState } from '../core/weather'
import { useWeather } from '../data/client/weather'
import { weatherManifest } from './weather/manifest'
import type { WeatherProps } from './weather/manifest'

interface WeatherWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  now: number
}

export function WeatherWidget(input: WeatherWidgetProps) {
  const parsed = weatherManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="天气配置无效" />
  return <WeatherContent {...input} value={parsed.data} />
}

function WeatherContent({
  value,
  size,
  perfTier,
  now,
}: WeatherWidgetProps & { value: WeatherProps }) {
  const view = weatherView(value, perfTier)
  const { status, city, payload, updatedAt } = useWeather(value.cityId, view.refreshSec)
  const compact = size === 'sm'

  if (!city) {
    return (
      <div className="flex h-full w-full flex-col justify-center">
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}>
          {value.emptyText || '在控制端选择城市'}
        </p>
      </div>
    )
  }

  const stale: WeatherCacheState | null =
    updatedAt > 0 ? weatherCacheState(updatedAt, now) : null
  const unavailable = status === 'unavailable' || stale === 'expired'
  const condition = payload ? weatherCondition(payload.now.code) : null
  const temperature = unavailable ? null : payload?.now.tempC

  return (
    <div className="flex h-full w-full min-w-0 flex-col justify-center gap-[0.6vh]">
      <div className="flex min-w-0 items-baseline gap-[1vw]">
        <span
          className="truncate text-[var(--muted)]"
          style={{ fontSize: 'calc(2.4 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {city.name}
        </span>
        <span
          className="font-light tabular-nums tracking-[-0.02em]"
          style={{
            fontSize: `calc(${compact ? 3.6 : 5.4} * var(--fsu) * var(--font-scale, 1))`,
            lineHeight: 1,
          }}
        >
          {formatTemperature(temperature)}
        </span>
        {condition ? (
          <span className="flex min-w-0 items-center gap-[0.4vw]">
            <WeatherGlyph icon={condition.icon} />
            <span
              className="truncate"
              style={{ fontSize: 'calc(2.3 * var(--fsu) * var(--font-scale, 1))' }}
            >
              {status === 'loading' && !payload ? '读取中' : condition.label}
            </span>
          </span>
        ) : null}
      </div>

      {unavailable ? (
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.2 * var(--fsu) * var(--font-scale, 1))' }}>
          {value.emptyText || '天气暂不可用'}
        </p>
      ) : null}

      {!compact && !unavailable && view.showHumidity && payload ? (
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2 * var(--fsu) * var(--font-scale, 1))' }}>
          湿度 {Math.round(payload.now.humidity)}%
          {view.showWind ? ` · 风 ${Math.round(payload.now.windKph)} km/h` : ''}
        </p>
      ) : null}

      {!compact && !unavailable && view.showForecast && payload ? (
        <Forecast payload={payload} count={view.dayCount} now={now} />
      ) : null}

      {!compact && view.showUpdated && updatedAt > 0 && !unavailable ? (
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}>
          {weatherUpdatedLabel(updatedAt, now)}
        </p>
      ) : null}

      {!unavailable && status === 'stale' ? (
        <p className="text-[var(--warn)]" style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}>
          数据可能已过期
        </p>
      ) : null}
    </div>
  )
}

function Forecast({
  payload,
  count,
  now,
}: {
  payload: WeatherPayload
  count: 1 | 3
  now: number
}) {
  const today = localDateKey(now)
  return (
    <div className="flex min-w-0 gap-[1.4vw]">
      {payload.days.slice(0, count).map((day) => {
        const condition = weatherCondition(day.code)
        return (
          <div key={day.date} className="flex min-w-0 flex-col">
            <span
              className="truncate text-[var(--muted)]"
              style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}
            >
              {day.date === today ? '今天' : day.date.slice(5).replace('-', '/')}
            </span>
            <span className="flex items-center gap-[0.3vw]">
              <WeatherGlyph icon={condition.icon} />
              <span style={{ fontSize: 'calc(2 * var(--fsu) * var(--font-scale, 1))' }}>
                {formatTemperatureRange(day.minC, day.maxC)}
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** 统一线性图标，不出现 emoji、彩色插画或天气动画。 */
export function WeatherGlyph({ icon }: { icon: WeatherIcon }) {
  const size = 'calc(2.4 * var(--fsu) * var(--font-scale, 1))'
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ width: size, height: size, flex: '0 0 auto' }}
    >
      {icon === 'sun' ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </>
      ) : null}
      {icon === 'cloud' ? <path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 11 3.5 3.5 0 0 0 7 18Z" /> : null}
      {icon === 'rain' ? (
        <>
          <path d="M7 15h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 8 3.5 3.5 0 0 0 7 15Z" />
          <path d="M8 18v2M12 18v3M16 18v2" />
        </>
      ) : null}
      {icon === 'snow' ? (
        <>
          <path d="M7 15h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 8 3.5 3.5 0 0 0 7 15Z" />
          <path d="M8 19h.01M12 20h.01M16 19h.01" />
        </>
      ) : null}
      {icon === 'storm' ? (
        <>
          <path d="M7 15h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 8 3.5 3.5 0 0 0 7 15Z" />
          <path d="M13 16l-2 4h3l-2 4" />
        </>
      ) : null}
      {icon === 'fog' ? <path d="M4 12h16M6 16h12M8 8h8" /> : null}
    </svg>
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
