import type { PerfTier } from './spec/types'

/**
 * 计时器状态机（D052）：纯函数，不碰 DOM / 存储。
 * 运行中的剩余时间优先用单调时钟，刷新恢复时退回持久化的 endsAt，
 * 因此手动改系统时间不会让倒计时跳变。
 */
export type TimerMode = 'countdown' | 'pomodoro'
export type TimerPhase = 'countdown' | 'focus' | 'short' | 'long'
export type TimerStatus = 'idle' | 'running' | 'paused' | 'done'

export interface TimerConfig {
  mode: TimerMode
  durationSec: number
  focusSec: number
  breakSec: number
  longBreakSec: number
  rounds: number
  autoNext: boolean
  showProgress: boolean
  label: string
  idleText: string
}

export interface TimerState {
  phase: TimerPhase
  status: TimerStatus
  remainingSec: number
  /** 页面刷新后的恢复依据。 */
  endsAt: number | null
  /** 运行期单调时钟终点；刷新后为 null。 */
  monoEndsAt: number | null
  /** 当前循环内已完成的专注数；长休息后归零。 */
  round: number
  updatedAt: number
}

export interface TimerClocks {
  wallNow: number
  monoNow: number | null
}

export const TIMER_STALE_MS = 24 * 60 * 60_000

export function timerClocks(wallNow = Date.now(), monoNow?: number | null): TimerClocks {
  const mono =
    monoNow !== undefined
      ? monoNow
      : typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : null
  return { wallNow, monoNow: mono }
}

export function phaseSeconds(config: TimerConfig, phase: TimerPhase): number {
  if (phase === 'countdown') return config.durationSec
  if (phase === 'focus') return config.focusSec
  if (phase === 'short') return config.breakSec
  return config.longBreakSec
}

export function initialTimerState(config: TimerConfig, now = 0): TimerState {
  const phase: TimerPhase = config.mode === 'pomodoro' ? 'focus' : 'countdown'
  return {
    phase,
    status: 'idle',
    remainingSec: phaseSeconds(config, phase),
    endsAt: null,
    monoEndsAt: null,
    round: 0,
    updatedAt: now,
  }
}

/** 运行中按单调时钟算剩余秒；暂停/未开始时直接用持久化值。 */
export function remainingSeconds(state: TimerState, clocks: TimerClocks): number {
  if (state.status !== 'running') return state.remainingSec

  let end: number | null = null
  let now: number | null = null
  if (state.monoEndsAt !== null && clocks.monoNow !== null) {
    end = state.monoEndsAt
    now = clocks.monoNow
  } else if (state.endsAt !== null) {
    end = state.endsAt
    now = clocks.wallNow
  }
  if (end === null || now === null) return state.remainingSec
  return Math.max(0, Math.ceil((end - now) / 1000))
}

export function startTimer(state: TimerState, config: TimerConfig, clocks: TimerClocks): TimerState {
  if (state.status === 'running') return state

  const restart = state.status === 'done' || state.remainingSec <= 0
  const phase = restart ? (config.mode === 'pomodoro' ? 'focus' : 'countdown') : state.phase
  const seconds = restart ? phaseSeconds(config, phase) : state.remainingSec
  return {
    ...state,
    phase,
    status: 'running',
    remainingSec: seconds,
    endsAt: clocks.wallNow + seconds * 1000,
    monoEndsAt: clocks.monoNow === null ? null : clocks.monoNow + seconds * 1000,
    round: restart ? 0 : state.round,
    updatedAt: clocks.wallNow,
  }
}

export function pauseTimer(state: TimerState, clocks: TimerClocks): TimerState {
  if (state.status !== 'running') return state
  const remaining = remainingSeconds(state, clocks)
  return {
    ...state,
    status: remaining <= 0 ? 'done' : 'paused',
    remainingSec: remaining,
    endsAt: null,
    monoEndsAt: null,
    updatedAt: clocks.wallNow,
  }
}

export function resetTimer(config: TimerConfig, clocks: TimerClocks): TimerState {
  return initialTimerState(config, clocks.wallNow)
}

function autoStart(state: TimerState, config: TimerConfig, clocks: TimerClocks, enabled: boolean): TimerState {
  const idle: TimerState = {
    ...state,
    status: 'idle',
    endsAt: null,
    monoEndsAt: null,
    updatedAt: clocks.wallNow,
  }
  return enabled ? startTimer(idle, config, clocks) : idle
}

/** 阶段切换：只改文本与状态，不做全屏动画；autoNext=false 时等待用户点击。 */
function nextPhase(
  state: TimerState,
  config: TimerConfig,
  clocks: TimerClocks,
  autoStartNext: boolean,
): TimerState {
  if (state.phase === 'countdown') {
    return {
      ...state,
      status: 'done',
      remainingSec: 0,
      endsAt: null,
      monoEndsAt: null,
      updatedAt: clocks.wallNow,
    }
  }

  if (state.phase === 'focus') {
    const completed = state.round + 1
    const longBreak = completed >= config.rounds
    const phase: TimerPhase = longBreak ? 'long' : 'short'
    const round = longBreak ? 0 : completed
    return autoStart(
      { ...state, phase, round, remainingSec: phaseSeconds(config, phase) },
      config,
      clocks,
      config.autoNext && autoStartNext,
    )
  }

  return autoStart(
    { ...state, phase: 'focus', remainingSec: phaseSeconds(config, 'focus') },
    config,
    clocks,
    config.autoNext && autoStartNext,
  )
}

/**
 * 每次渲染 / 每秒 tick 调用：更新剩余秒，到点后进入下一阶段。
 * autoStartNext 仅用于正常运行；刷新恢复时传 false，避免页面一开就自动开始。
 */
export function syncTimer(
  state: TimerState,
  config: TimerConfig,
  clocks: TimerClocks,
  autoStartNext = true,
): TimerState {
  if (state.status !== 'running') return state

  const remaining = remainingSeconds(state, clocks)
  if (remaining > 0) {
    return remaining === state.remainingSec ? state : { ...state, remainingSec: remaining }
  }
  return nextPhase(state, config, clocks, autoStartNext)
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const rest = safe % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`
}

export interface TimerView {
  remainingSec: number
  text: string
  phaseLabel: string
  status: TimerStatus
  progress: number
  showProgress: boolean
  idleText: string
}

export function timerView(
  state: TimerState,
  config: TimerConfig,
  clocks: TimerClocks,
  perfTier: PerfTier,
): TimerView {
  const remaining = remainingSeconds(state, clocks)
  const total = Math.max(1, phaseSeconds(config, state.phase))
  const phaseLabel =
    state.phase === 'countdown'
      ? config.label || '倒计时'
      : state.phase === 'focus'
        ? config.label || '专注'
        : state.phase === 'short'
          ? '短休息'
          : '长休息'

  return {
    remainingSec: remaining,
    text: formatDuration(remaining),
    phaseLabel,
    status: state.status,
    progress: Math.min(1, Math.max(0, 1 - remaining / total)),
    // 低配强制关闭进度环，仍保留每秒文本更新（TMR-06）。
    showProgress: perfTier !== 'low' && config.showProgress,
    idleText: config.idleText,
  }
}

/** 存储数据可能是旧版本或被手改：形状不合法直接回到未开始。 */
export function restoreTimer(raw: unknown, config: TimerConfig, clocks: TimerClocks): TimerState {
  if (typeof raw !== 'object' || raw === null) return initialTimerState(config, clocks.wallNow)
  const value = raw as Partial<TimerState>

  const phases: TimerPhase[] = ['countdown', 'focus', 'short', 'long']
  const statuses: TimerStatus[] = ['idle', 'running', 'paused', 'done']
  if (!phases.includes(value.phase as TimerPhase)) return initialTimerState(config, clocks.wallNow)
  if (!statuses.includes(value.status as TimerStatus)) return initialTimerState(config, clocks.wallNow)

  const remaining = typeof value.remainingSec === 'number' ? value.remainingSec : 0
  const endsAt = typeof value.endsAt === 'number' ? value.endsAt : null
  if (!Number.isFinite(remaining) || remaining < 0 || remaining > 86_400) {
    return initialTimerState(config, clocks.wallNow)
  }
  // 超过 24 小时的运行状态视为过期，回到未开始。
  if (value.status === 'running' && endsAt !== null && clocks.wallNow - endsAt > TIMER_STALE_MS) {
    return initialTimerState(config, clocks.wallNow)
  }

  const restored: TimerState = {
    phase: value.phase as TimerPhase,
    status: value.status as TimerStatus,
    remainingSec: remaining,
    endsAt,
    monoEndsAt: null,
    round: typeof value.round === 'number' && value.round >= 0 ? Math.round(value.round) : 0,
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : clocks.wallNow,
  }

  // 刷新后已到点：直接显示结束态/下一阶段，不自动开始（TMR-03）。
  return restored.status === 'running' ? syncTimer(restored, config, clocks, false) : restored
}
