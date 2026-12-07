import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { SlotLayout } from '../renderer/SlotLayout'
import { deriveTickerSpec, getQuietState } from '../core/scheduler'
import { useSpaceStore } from '../stores/spaceStore'

type ThemeVars = CSSProperties & {
  '--font-scale'?: string
  '--accent'?: string
}

const QUIET_REFRESH_MS = 15_000

export function DisplayPage() {
  const space = useSpaceStore((state) => state.space)
  const spec = useSpaceStore((state) => state.spec)
  const events = useSpaceStore((state) => state.events)
  const cloud = useSpaceStore((state) => state.cloud)
  const status = useSpaceStore((state) => state.status)
  const init = useSpaceStore((state) => state.init)

  const [now, setNow] = useState(() => Date.now())
  const [tickerIndex, setTickerIndex] = useState(0)

  useEffect(() => {
    init()
  }, [init])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), QUIET_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  const tickerInterval = space?.rules.tickerIntervalMs ?? 20_000

  useEffect(() => {
    const timer = setInterval(() => setTickerIndex((index) => index + 1), tickerInterval)
    return () => clearInterval(timer)
  }, [tickerInterval])

  const liveSpec = useMemo(
    () => (space && spec ? deriveTickerSpec(spec, space, events, now, tickerIndex) : null),
    [space, spec, events, now, tickerIndex],
  )

  const quiet = useMemo(
    () => (space ? getQuietState(space, events, now) : null),
    [space, events, now],
  )

  if (!space || !liveSpec) {
    return <div className="h-[100dvh] w-full bg-[var(--bg)]" />
  }

  const style: ThemeVars = {
    '--font-scale': String(liveSpec.theme.fontScale),
    '--accent': liveSpec.theme.accent ?? 'var(--accent)',
  }

  return (
    <main
      data-theme={liveSpec.theme.mode}
      style={style}
      className="display-root relative h-[100dvh] w-full select-none overflow-hidden bg-[var(--bg)] text-[var(--text)]"
    >
      {quiet?.active ? (
        <QuietView quiet={quiet} />
      ) : (
        <SlotLayout spec={liveSpec} space={space} />
      )}

      {cloud && status !== 'online' ? (
        <div className="pointer-events-none absolute right-4 top-4 z-10 rounded-full bg-[var(--surface)] px-3 py-1 text-[11px] text-[var(--muted)]">
          {status === 'connecting' ? '正在连接云端' : '云端已断开 · 保留最后一帧'}
        </div>
      ) : null}
    </main>
  )
}

function QuietView({ quiet }: { quiet: NonNullable<ReturnType<typeof getQuietState>> }) {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center text-center opacity-60"
      style={{ gap: 'calc(3 * var(--fsu))', paddingInline: 'calc(8 * var(--fsu))' }}
    >
      <p
        className="tracking-[0.32em] text-[var(--muted)]"
        style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
      >
        安静时段
      </p>

      <p className="font-medium" style={{ fontSize: 'calc(6 * var(--fsu) * var(--font-scale, 1))' }}>
        {quiet.sleeping} 人在睡
      </p>

      {quiet.queuedUrgent > 0 ? (
        <p
          className="text-[var(--warn)]"
          style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {quiet.queuedUrgent} 条紧急留言排队中
        </p>
      ) : null}

      {quiet.wakeMessage ? (
        <p
          className="max-w-[80%] text-[var(--text)]"
          style={{ fontSize: 'calc(4.4 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {quiet.wakeMessage.payload.text.slice(0, 30)}
        </p>
      ) : null}
    </div>
  )
}
