import { lazy, Suspense } from 'react'
import { isDisplayRoute } from '../platform/route'

/**
 * 路由级拆包：屏端不需要加载控制端的页面与编辑器，
 * 控制端也不需要加载屏端的渲染运行时。首屏只留 App 与路由判断。
 */
const DisplayPage = lazy(() =>
  import('../pages/DisplayPage').then((module) => ({ default: module.DisplayPage })),
)
const ControlApp = lazy(() =>
  import('./ControlApp').then((module) => ({ default: module.ControlApp })),
)

export default function App() {
  const display = isDisplayRoute()

  return (
    <Suspense fallback={<div className="h-[100dvh] w-full bg-[var(--bg)]" aria-busy="true" />}>
      {display ? <DisplayPage /> : <ControlApp />}
    </Suspense>
  )
}
