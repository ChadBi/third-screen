import { useEffect, useState } from 'react'

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'long',
})

export function ClockWidget() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="flex flex-wrap items-baseline gap-x-[2vw] gap-y-[0.6vw]">
      <span
        className="font-light tracking-[-0.04em]"
        style={{
          fontSize: 'calc(11 * var(--fsu) * var(--font-scale, 1))',
          lineHeight: 1,
        }}
      >
        {timeFormatter.format(now)}
      </span>
      <span
        className="text-[var(--muted)]"
        style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {dateFormatter.format(now)}
      </span>
    </div>
  )
}
