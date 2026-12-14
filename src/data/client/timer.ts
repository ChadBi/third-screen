import { useCallback, useEffect, useRef, useState } from 'react'
import type { PerfTier } from '../../core/spec/types'
import {
  initialTimerState,
  pauseTimer,
  resetTimer,
  restoreTimer,
  startTimer,
  syncTimer,
  timerClocks,
  timerView,
} from '../../core/timer'
import type { TimerConfig, TimerState, TimerView } from '../../core/timer'

const KEY_PREFIX = 'timer:v1:'

function storageKey(blockId: string): string {
  return `${KEY_PREFIX}${blockId}`
}

function readState(blockId: string): unknown {
  try {
    const raw = localStorage.getItem(storageKey(blockId))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** 返回 false 表示本机存储不可用，计时只在本次会话有效。 */
function writeState(blockId: string, state: TimerState): boolean {
  try {
    localStorage.setItem(
      storageKey(blockId),
      JSON.stringify({
        phase: state.phase,
        status: state.status,
        remainingSec: state.remainingSec,
        endsAt: state.endsAt,
        round: state.round,
        updatedAt: state.updatedAt,
      }),
    )
    return true
  } catch {
    return false
  }
}

export interface TimerController {
  state: TimerState
  view: TimerView
  persistent: boolean
  start: () => void
  pause: () => void
  reset: () => void
}

/**
 * 本机计时（D052）：状态只存 localStorage，不跨设备、不进 Transport。
 * 运行时用单调时钟推进；刷新后按持久化的 endsAt 恢复。
 */
export function useTimer(blockId: string, config: TimerConfig, perfTier: PerfTier): TimerController {
  const configRef = useRef(config)
  configRef.current = config

  const [state, setState] = useState<TimerState>(() =>
    restoreTimer(readState(blockId), config, timerClocks()),
  )
  const [persistent, setPersistent] = useState(true)

  // 配置变化只影响未开始/已结束的展示；运行中的会话不被改写。
  useEffect(() => {
    setState((current) =>
      current.status === 'idle' || current.status === 'done'
        ? initialTimerState(configRef.current, Date.now())
        : current,
    )
  }, [
    config.mode,
    config.durationSec,
    config.focusSec,
    config.breakSec,
    config.longBreakSec,
    config.rounds,
  ])

  // 运行中只保留一个 setTimeout，对齐到下一个整秒，避免 setInterval 累积。
  useEffect(() => {
    if (state.status !== 'running') return

    let timer: ReturnType<typeof setTimeout> | null = null
    const tick = () => {
      setState((current) => syncTimer(current, configRef.current, timerClocks()))
      const delay = 1000 - (Date.now() % 1000)
      timer = setTimeout(tick, delay)
    }
    timer = setTimeout(tick, 1000 - (Date.now() % 1000))

    return () => {
      if (timer !== null) clearTimeout(timer)
    }
  }, [state.status])

  useEffect(() => {
    setPersistent(writeState(blockId, state))
  }, [blockId, state])

  const start = useCallback(() => {
    setState((current) => startTimer(current, configRef.current, timerClocks()))
  }, [])

  const pause = useCallback(() => {
    setState((current) => pauseTimer(current, timerClocks()))
  }, [])

  const reset = useCallback(() => {
    setState(resetTimer(configRef.current, timerClocks()))
  }, [])

  return {
    state,
    view: timerView(state, config, timerClocks(), perfTier),
    persistent,
    start,
    pause,
    reset,
  }
}
