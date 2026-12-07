import { useEffect, useState } from 'react'
import type { Slot, WidgetPropValue } from '../core/model'

const DAY_MS = 24 * 60 * 60_000
const REFRESH_MS = 30_000

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
})

function readTarget(props: Record<string, WidgetPropValue>): { date: Date; text: string } | null {
  const target = props.target
  if (typeof target !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(target)) return null

  const date = new Date(`${target}T00:00:00`)
  if (Number.isNaN(date.getTime())) return null

  return { date, text: dateFormatter.format(date) }
}

export function CountdownWidget({
  slot,
  props,
}: {
  slot: Slot
  props: Record<string, WidgetPropValue>
}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [])

  const target = readTarget(props)
  const label = typeof props.label === 'string' ? props.label : '倒计时'
  const big = props.style !== 'normal' && (slot === 'main' || props.style === 'big')

  if (!target) {
    return (
      <p className="text-[var(--muted)]" style={{ fontSize: 'calc(3 * var(--fsu) * var(--font-scale, 1))' }}>
        {label} · 日期待设置
      </p>
    )
  }

  const startOfTarget = new Date(target.date)
  startOfTarget.setHours(0, 0, 0, 0)
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const days = Math.max(0, Math.ceil((startOfTarget.getTime() - startOfToday.getTime()) / DAY_MS))

  return (
    <div className="flex h-full flex-col justify-center">
      <p
        className="text-[var(--muted)]"
        style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {label}
      </p>

      <div className="mt-[1.5vw] flex items-baseline gap-[1.4vw]">
        <span
          className="font-light tracking-[-0.04em]"
          style={{
            fontSize: `calc(${big ? 13 : 8} * var(--fsu) * var(--font-scale, 1))`,
            lineHeight: 1,
          }}
        >
          {days}
        </span>
        <span style={{ fontSize: 'calc(3.4 * var(--fsu) * var(--font-scale, 1))' }}>天</span>
      </div>

      <p
        className="mt-[1.2vw] text-[var(--muted)]"
        style={{ fontSize: 'calc(2.2 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {days === 0 ? '就是今天' : `到 ${target.text}`}
      </p>
    </div>
  )
}
