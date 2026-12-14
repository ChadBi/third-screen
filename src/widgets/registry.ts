import { lazy } from 'react'
import type { ComponentType, LazyExoticComponent } from 'react'
import type { BlockProps } from '../renderer/types'
import { importWithRetry } from '../renderer/lazy-with-retry'

type RendererModule = { default: ComponentType<BlockProps> }

/**
 * renderer 注册表：按文件约定 `widgets/<id>/renderer.tsx` 自动发现并懒加载。
 * 新增组件只需要加 manifest 与 renderer 两个文件，不用改分发逻辑。
 * chunk 首次加载失败时重试一次（弱网/发布后旧 chunk 失效）。
 */
const modules = import.meta.glob<RendererModule>('./*/renderer.tsx')

function idFromPath(path: string): string {
  const match = /^\.\/([^/]+)\/renderer\.tsx$/.exec(path)
  return match?.[1] ?? ''
}

export const WIDGET_RENDERERS: Record<string, LazyExoticComponent<ComponentType<BlockProps>>> =
  Object.fromEntries(
    Object.entries(modules)
      .map(([path, load]) => [idFromPath(path), lazy(() => importWithRetry(load))] as const)
      .filter(([id]) => id.length > 0),
  )

export function hasRenderer(id: string): boolean {
  return id in WIDGET_RENDERERS
}
