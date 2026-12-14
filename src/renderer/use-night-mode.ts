import { useEffect, useState } from 'react'
import {
  isNightWindow,
  NIGHT_WAKE_MS,
  nightDimOpacity,
  nightPhase,
  nightShift,
} from '../core/night'
import type { NightPhase, NightSettings } from '../core/night'
import type { PerfTier } from '../core/spec/types'
import { useNightStore } from '../stores/nightStore'

export interface NightView {
  settings: NightSettings
  phase: NightPhase
  opacity: number
  shift: { x: number; y: number } | null
}

/**
 * 触摸或点击都算"要看一眼"：监听挂在 window 上，不占用屏上元素的事件，
 * 压暗层因此可以一直 pointer-events: none，勾选待办、开设置照常可用。
 */
export function useNightMode(tier: PerfTier, now: number): NightView {
  const settings = useNightStore((state) => state.settings)
  const [wakeUntil, setWakeUntil] = useState(0)

  useEffect(() => {
    if (!settings.enabled) return

    const wake = () => {
      const at = Date.now()
      if (!isNightWindow(at, settings.start, settings.end)) return
      setWakeUntil(at + NIGHT_WAKE_MS)
    }

    // 旧 WebView 不一定派发 PointerEvent，touchstart 兜底；重复触发只是把时间往后顺延
    window.addEventListener('pointerdown', wake, { passive: true })
    window.addEventListener('touchstart', wake, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('touchstart', wake)
    }
  }, [settings.enabled, settings.start, settings.end])

  // 30 秒到点用一个 timer 回落到压暗；已经过期的唤醒时间不再起表，等下次触摸重写
  useEffect(() => {
    const delay = wakeUntil - Date.now()
    if (delay <= 0) return
    const timer = window.setTimeout(() => setWakeUntil(0), delay)
    return () => window.clearTimeout(timer)
  }, [wakeUntil])

  const phase = nightPhase(settings, now, wakeUntil)

  return {
    settings,
    phase,
    opacity: nightDimOpacity(settings, phase),
    shift: nightShift(settings, phase, tier, now),
  }
}
