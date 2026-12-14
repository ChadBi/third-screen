import { useRef } from 'react'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useTimer } from '../data/client/timer'
import { timerManifest } from './timer/manifest'
import type { TimerProps } from './timer/manifest'

interface TimerWidgetProps {
  blockId: string
  /** 本机计时按屏隔离；缺省时退回 local。 */
  screenId?: string
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  /** 只允许屏端点击；控制端预览只展示配置。 */
  interactive: boolean
}

const RESET_HOLD_MS = 1500

export function TimerWidget(input: TimerWidgetProps) {
  const parsed = timerManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="计时器配置无效" />
  return <TimerContent {...input} value={parsed.data} />
}

function TimerContent({
  blockId,
  screenId,
  value,
  perfTier,
  interactive,
}: TimerWidgetProps & { value: TimerProps }) {
  const timer = useTimer(`${screenId ?? 'local'}:${blockId}`, value, perfTier)
  const view = timer.view
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearHold = () => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current)
      holdTimer.current = null
    }
  }

  const beginHold = () => {
    if (!interactive) return
    clearHold()
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null
      timer.reset()
    }, RESET_HOLD_MS)
  }

  const endHold = () => {
    clearHold()
  }

  const toggle = () => {
    if (!interactive) return
    if (view.status === 'running') timer.pause()
    else timer.start()
  }

  const done = view.status === 'done'
  const phaseHint =
    view.status === 'running'
      ? '点一下暂停'
      : view.status === 'paused'
        ? '已暂停 · 点一下继续'
        : done
          ? '点一下重新开始'
          : view.idleText

  const roundBase = timer.state.phase === 'focus' ? timer.state.round + 1 : timer.state.round
  const roundLabel =
    value.mode === 'pomodoro' && view.status !== 'idle'
      ? `第 ${Math.min(value.rounds, Math.max(1, roundBase))}/${value.rounds} 轮`
      : ''

  return (
    <div className="flex h-full w-full min-w-0 flex-col items-center justify-center gap-[1vh]">
      <button
        type="button"
        onClick={toggle}
        aria-label={done ? '重新开始计时' : view.status === 'running' ? '暂停计时' : '开始计时'}
        aria-disabled={!interactive}
        className="flex min-h-[calc(10*var(--fsu))] w-full min-w-0 flex-col items-center justify-center gap-[0.6vh] rounded-[0.4em] px-[2%] text-center"
        style={{ cursor: interactive ? 'pointer' : 'default' }}
      >
        {roundLabel ? (
          <span
            className="text-[var(--muted)]"
            style={{ fontSize: 'calc(2.1 * var(--fsu) * var(--font-scale, 1))' }}
          >
            {roundLabel}
          </span>
        ) : null}

        <span
          className="font-light tabular-nums tracking-[-0.03em]"
          style={{
            color: done ? 'var(--accent)' : 'var(--text)',
            fontSize: 'calc(9 * var(--fsu) * var(--font-scale, 1))',
            lineHeight: 1,
          }}
        >
          {done ? '时间到' : view.text}
        </span>

        <span
          className={done ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}
          style={{ fontSize: 'calc(2.5 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {view.phaseLabel}
          {` · ${phaseHint}`}
        </span>
      </button>

      {view.showProgress ? (
        <div
          className="h-[0.4em] w-full overflow-hidden rounded-full"
          style={{ background: 'var(--surface)' }}
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${Math.round(view.progress * 100)}%`,
              background: 'var(--accent)',
            }}
          />
        </div>
      ) : null}

      <div className="flex w-full items-center justify-between gap-[2vw]">
        <span
          className="truncate text-[var(--muted)]"
          style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {timer.persistent ? '只在本机计时' : '存储不可用 · 刷新后重置'}
        </span>
        {interactive ? (
          <button
            type="button"
            onPointerDown={beginHold}
            onPointerUp={endHold}
            onPointerLeave={endHold}
            onPointerCancel={endHold}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') beginHold()
            }}
            onKeyUp={(event) => {
              if (event.key === 'Enter' || event.key === ' ') endHold()
            }}
            aria-label="按住 1.5 秒重置计时"
            className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full text-[var(--muted)]"
            style={{ fontSize: 'calc(2 * var(--fsu) * var(--font-scale, 1))' }}
          >
            重置
          </button>
        ) : null}
      </div>
    </div>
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
