import { useCallback, useSyncExternalStore } from 'react'
import { clockRefreshDelay } from '../core/clock'

/**
 * 中央时钟：整个应用只保留一个定时器。
 * 默认在分钟边界通知；只有显式请求秒时才每秒通知（clock 的 HH:mm:ss）。
 */
let current = Date.now()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null
let secondsSubscribers = 0
let visibilityBound = false

function schedule(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  if (listeners.size === 0) return

  const seconds = secondsSubscribers > 0
  timer = setTimeout(() => {
    timer = null
    current = Date.now()
    listeners.forEach((listener) => listener())
    schedule()
  }, clockRefreshDelay(current, seconds))
}

function onVisibility(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  current = Date.now()
  listeners.forEach((listener) => listener())
  schedule()
}

function ensureVisibility(): void {
  if (visibilityBound || typeof document === 'undefined') return
  visibilityBound = true
  document.addEventListener('visibilitychange', onVisibility)
}

export function subscribeClock(listener: () => void, seconds: boolean): () => void {
  ensureVisibility()
  listeners.add(listener)
  if (seconds) secondsSubscribers += 1
  schedule()

  return () => {
    listeners.delete(listener)
    if (seconds) secondsSubscribers = Math.max(0, secondsSubscribers - 1)
    schedule()
  }
}

export function getClockNow(): number {
  return current
}

/** 测试与屏端恢复可见时手动推进，不额外创建定时器。 */
export function refreshClockNow(): void {
  current = Date.now()
  listeners.forEach((listener) => listener())
  schedule()
}

export function useClockNow(seconds = false): number {
  const subscribe = useCallback(
    (listener: () => void) => subscribeClock(listener, seconds),
    [seconds],
  )
  return useSyncExternalStore(subscribe, getClockNow, getClockNow)
}
