import { useEffect, useState } from 'react'

export type WakeLockState = 'idle' | 'active' | 'unsupported' | 'denied'

interface WakeLockSentinelLike {
  released: boolean
  release: () => Promise<void>
  addEventListener: (type: 'release', listener: () => void) => void
}

interface WakeLockLike {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>
}

function getWakeLock(): WakeLockLike | null {
  if (typeof navigator === 'undefined') return null
  const nav = navigator as Navigator & { wakeLock?: WakeLockLike }
  return nav.wakeLock ?? null
}

/**
 * 屏端常亮：可见时持有 wake lock，切回前台自动续上。
 * 失败只返回状态，由 UI 引导改用 Fully Kiosk Browser。
 */
export function useWakeLock(enabled: boolean): WakeLockState {
  const [state, setState] = useState<WakeLockState>(() =>
    getWakeLock() ? 'idle' : 'unsupported',
  )

  useEffect(() => {
    if (!enabled) return

    const lock = getWakeLock()
    if (!lock) return

    let disposed = false
    let sentinel: WakeLockSentinelLike | null = null

    const request = async () => {
      if (document.visibilityState !== 'visible') return

      try {
        const next = await lock.request('screen')
        if (disposed) {
          void next.release()
          return
        }
        sentinel = next
        setState('active')
        next.addEventListener('release', () => {
          sentinel = null
          if (!disposed) setState('idle')
        })
      } catch {
        if (!disposed) setState('denied')
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel) void request()
    }

    void request()
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      const current = sentinel
      sentinel = null
      if (current) void current.release()
    }
  }, [enabled])

  return state
}
