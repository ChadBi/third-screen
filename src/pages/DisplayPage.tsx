import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { SlotLayout } from '../renderer/SlotLayout'
import { deriveTickerSpec, getQuietState } from '../core/scheduler'
import { useWakeLock } from '../platform/wake-lock'
import { useDeviceStore } from '../stores/deviceStore'
import { useSpaceStore } from '../stores/spaceStore'
import { DisplaySettings } from './DisplaySettings'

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

  const lowPower = useDeviceStore((state) => state.lowPower)
  const initDevice = useDeviceStore((state) => state.init)

  const [now, setNow] = useState(() => Date.now())
  const [tickerIndex, setTickerIndex] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [wakeHintDismissed, setWakeHintDismissed] = useState(false)
  const wakeState = useWakeLock(true)

  useEffect(() => {
    init()
    initDevice()
  }, [init, initDevice])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), QUIET_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  const tickerInterval = space?.rules.tickerIntervalMs ?? 20_000

  // 低配模式停掉 ticker 轮播：保留当前一条，减少渲染与唤醒。
  useEffect(() => {
    if (lowPower) return
    const timer = setInterval(() => setTickerIndex((index) => index + 1), tickerInterval)
    return () => clearInterval(timer)
  }, [tickerInterval, lowPower])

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

  const showWakeHint =
    !wakeHintDismissed &&
    !settingsOpen &&
    (wakeState === 'unsupported' || wakeState === 'denied')

  return (
    <main
      data-theme={liveSpec.theme.mode}
      data-low-power={lowPower ? 'true' : 'false'}
      data-wake-lock={wakeState}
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
          {status === 'connecting'
            ? '正在连接云端'
            : status === 'degraded'
              ? '云端连接不稳定 · 保留最后一帧'
              : '云端已断开 · 保留最后一帧'}
        </div>
      ) : null}

      {showWakeHint ? (
        <div className="absolute bottom-4 left-4 z-10 max-w-[80%] rounded-2xl bg-[var(--surface)] px-3 py-2 text-[11px] leading-relaxed text-[var(--warn)]">
          <p>这台设备无法保持常亮，建议用 Fully Kiosk Browser 开启全屏与常亮。</p>
          <button
            type="button"
            onClick={() => setWakeHintDismissed(true)}
            aria-label="关闭常亮提示"
            className="mt-1 text-[11px] text-[var(--muted)]"
          >
            知道了
          </button>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        aria-label="屏端设置"
        className="absolute bottom-2 right-2 z-10 flex size-9 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--muted)] opacity-25 transition-opacity hover:opacity-80 focus:opacity-100"
      >
        <span aria-hidden="true">···</span>
      </button>

      {settingsOpen ? (
        <DisplaySettings wakeState={wakeState} onClose={() => setSettingsOpen(false)} />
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
