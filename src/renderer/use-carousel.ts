import { useEffect, useRef, useState } from 'react'

interface Subscriber {
  intervalMs: number
  nextAt: number
  notify: () => void
}

const subscribers = new Set<Subscriber>()
let timer: ReturnType<typeof setInterval> | null = null

function tick(): void {
  const now = Date.now()
  for (const subscriber of subscribers) {
    if (now < subscriber.nextAt) continue
    subscriber.nextAt = now + subscriber.intervalMs
    subscriber.notify()
  }
}

function ensureTimer(): void {
  if (subscribers.size > 0 && timer === null) {
    timer = setInterval(tick, 1_000)
  }
  if (subscribers.size === 0 && timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

/** 页面隐藏时暂停轮播；恢复后从当前张继续，不补播。 */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  )

  useEffect(() => {
    if (typeof document === 'undefined') return
    const onChange = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  return visible
}

/**
 * 全屏共享一个轮播定时器：album / board 等只注册回调，不各自 setInterval。
 * paused（低配、静默、页面隐藏）时固定展示第一张。
 */
export function useCarousel(count: number, intervalSec: number, paused: boolean): number {
  const [index, setIndex] = useState(0)
  const countRef = useRef(count)
  countRef.current = count

  useEffect(() => {
    setIndex((current) => (count > 0 ? current % count : 0))
  }, [count])

  useEffect(() => {
    if (paused || count <= 1) {
      setIndex(0)
      return
    }

    const intervalMs = Math.max(1, Math.round(intervalSec)) * 1_000
    const subscriber: Subscriber = {
      intervalMs,
      nextAt: Date.now() + intervalMs,
      notify: () => setIndex((current) => (countRef.current > 0 ? (current + 1) % countRef.current : 0)),
    }
    subscribers.add(subscriber)
    ensureTimer()

    return () => {
      subscribers.delete(subscriber)
      ensureTimer()
    }
  }, [count, intervalSec, paused])

  return count > 0 ? index % count : 0
}
