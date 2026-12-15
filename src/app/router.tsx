import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { parseRoute, routePath } from './routes'
import type { Route } from './routes'

const NAV_EVENT = 'third-screen:navigate'

function currentPath(): string {
  if (typeof window === 'undefined') return '/'
  return window.location.pathname.replace(/\/+$/, '') || '/'
}

/**
 * 80 行自封装路由，不引入 router 依赖（ARCHITECTURE 红线）。
 * pushState 后派发自定义事件，所有订阅者同步刷新。
 */
export function navigate(path: string, options: { replace?: boolean } = {}): void {
  if (typeof window === 'undefined') return
  const target = path.startsWith('/') ? path : `/${path}`
  if (target === currentPath()) return

  if (options.replace) window.history.replaceState(null, '', target)
  else window.history.pushState(null, '', target)

  window.dispatchEvent(new Event(NAV_EVENT))
  window.scrollTo({ top: 0 })
}

/** 手动把路由状态同步到当前 URL（返回拦截把地址推回去之后用）。 */
export function refreshRoute(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(NAV_EVENT))
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(currentPath()))

  useEffect(() => {
    const sync = () => setRoute(parseRoute(currentPath()))
    window.addEventListener('popstate', sync)
    window.addEventListener(NAV_EVENT, sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener(NAV_EVENT, sync)
    }
  }, [])

  return route
}

/** 当前的规范路径；深链别名（/screens）靠它 replace 到唯一那块屏。 */
export function useCanonicalRoute(route: Route): void {
  useEffect(() => {
    const canonical = route.name === 'not-found' ? null : routePath(route)
    if (!canonical) return
    if (canonical !== currentPath()) {
      window.history.replaceState(null, '', canonical)
    }
  }, [route])
}

/**
 * 未保存草稿的返回拦截（一次）。
 * 应用内返回统一走 requestLeave；浏览器返回把 URL 推回去并要求确认。
 */
export function useLeaveGuard(dirty: boolean): {
  requestLeave: (target: string) => void
  confirmOpen: boolean
  pending: string | null
  resolve: (discard: boolean) => void
} {
  const [pending, setPending] = useState<string | null>(null)
  const dirtyRef = useRef(dirty)
  const pathRef = useRef(currentPath())

  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])

  useEffect(() => {
    const onPop = () => {
      if (!dirtyRef.current) {
        pathRef.current = currentPath()
        return
      }
      const from = pathRef.current
      const to = currentPath()
      window.history.pushState(null, '', from)
      // 地址已推回，但 useRoute 已按弹出的 URL 算过一次，这里再同步一次。
      refreshRoute()
      setPending(to)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const requestLeave = useCallback((target: string) => {
    if (!dirtyRef.current) {
      navigate(target)
      return
    }
    setPending(target)
  }, [])

  const resolve = useCallback(
    (discard: boolean) => {
      const target = pending
      setPending(null)
      if (discard) {
        pathRef.current = target ?? '/'
        if (target) navigate(target)
      }
    },
    [pending],
  )

  return { requestLeave, confirmOpen: pending !== null, pending, resolve }
}

interface LinkProps {
  href: string
  children: ReactNode
  className?: string
  ariaLabel?: string
  ariaCurrent?: 'page' | undefined
  onNavigate?: () => void
  replace?: boolean
}

/** 保留 href 的可访问链接；普通左键走客户端路由。 */
export function Link({ href, children, className, ariaLabel, ariaCurrent, onNavigate, replace }: LinkProps) {
  const handle = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
      return
    }
    event.preventDefault()
    onNavigate?.()
    navigate(href, { replace })
  }

  return (
    <a href={href} className={className} aria-label={ariaLabel} aria-current={ariaCurrent} onClick={handle}>
      {children}
    </a>
  )
}
