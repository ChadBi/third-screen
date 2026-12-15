/**
 * 控制端路由表（IA v2）。
 * 纯函数，便于单测；不依赖浏览器 API，路由 hook 只在 router.tsx 里碰 history。
 */

export type Route =
  | { name: 'spaces' }
  | { name: 'new-space' }
  | { name: 'join-space' }
  | { name: 'control-settings' }
  | { name: 'server-settings' }
  | { name: 'about' }
  | { name: 'space'; spaceId: string }
  | { name: 'screen'; spaceId: string }
  | { name: 'screen-add'; spaceId: string }
  | { name: 'block'; spaceId: string; blockId: string }
  | { name: 'block-data'; spaceId: string; blockId: string }
  | { name: 'templates'; spaceId: string }
  | { name: 'ai'; spaceId: string }
  | { name: 'messages'; spaceId: string }
  | { name: 'photos'; spaceId: string }
  | { name: 'members'; spaceId: string }
  | { name: 'space-settings'; spaceId: string }
  | { name: 'connection'; spaceId: string }
  | { name: 'rules'; spaceId: string }
  | { name: 'not-found' }

export type PrimaryTab = 'spaces' | 'templates' | 'ai' | 'settings'

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function validId(segment: string | undefined): string | null {
  if (!segment) return null
  const value = decode(segment)
  return ID_PATTERN.test(value) ? value : null
}

function segments(pathname: string): string[] {
  return pathname.split('/').filter((segment) => segment.length > 0)
}

/** 把 URL 解析成路由对象；无法识别时返回 not-found，交给壳显示可返回的错误页。 */
export function parseRoute(pathname: string): Route {
  const parts = segments(pathname)

  if (parts.length === 0) return { name: 'spaces' }

  if (parts[0] === 'new' && parts.length === 1) return { name: 'new-space' }
  if (parts[0] === 'join' && parts.length === 1) return { name: 'join-space' }

  if (parts[0] === 'settings') {
    if (parts.length === 1) return { name: 'control-settings' }
    if (parts.length === 2 && parts[1] === 'server') return { name: 'server-settings' }
    if (parts.length === 2 && parts[1] === 'about') return { name: 'about' }
    return { name: 'not-found' }
  }

  if (parts[0] !== 's') return { name: 'not-found' }

  const spaceId = validId(parts[1])
  if (!spaceId) return { name: 'not-found' }
  if (parts.length === 2) return { name: 'space', spaceId }

  const section = parts[2]

  if (section === 'screen') {
    if (parts.length === 3) return { name: 'screen', spaceId }
    if (parts.length === 4 && parts[3] === 'add') return { name: 'screen-add', spaceId }
    const blockId = validId(parts[3])
    if (!blockId) return { name: 'not-found' }
    if (parts.length === 4) return { name: 'block', spaceId, blockId }
    if (parts.length === 5 && parts[4] === 'data') return { name: 'block-data', spaceId, blockId }
    return { name: 'not-found' }
  }

  // D092：本版单屏。多屏路由预留但不暴露，落到唯一那块屏。
  if (section === 'screens') {
    if (parts.length === 3) return { name: 'screen', spaceId }
    if (parts.length === 4 && validId(parts[3])) return { name: 'screen', spaceId }
    return { name: 'not-found' }
  }

  if (section === 'templates' && parts.length === 3) return { name: 'templates', spaceId }
  if (section === 'ai' && parts.length === 3) return { name: 'ai', spaceId }
  if (section === 'messages' && parts.length === 3) return { name: 'messages', spaceId }
  if (section === 'photos' && parts.length === 3) return { name: 'photos', spaceId }
  if (section === 'members' && parts.length === 3) return { name: 'members', spaceId }

  if (section === 'settings') {
    if (parts.length === 3) return { name: 'space-settings', spaceId }
    if (parts.length === 4 && parts[3] === 'connection') return { name: 'connection', spaceId }
    if (parts.length === 4 && parts[3] === 'rules') return { name: 'rules', spaceId }
  }

  return { name: 'not-found' }
}

/** 反向生成规范 URL；深链重定向与导航都用它，避免各处手写字符串。 */
export function routePath(route: Route): string {
  switch (route.name) {
    case 'spaces':
      return '/'
    case 'new-space':
      return '/new'
    case 'join-space':
      return '/join'
    case 'control-settings':
      return '/settings'
    case 'server-settings':
      return '/settings/server'
    case 'about':
      return '/settings/about'
    case 'space':
      return `/s/${route.spaceId}`
    case 'screen':
      return `/s/${route.spaceId}/screen`
    case 'screen-add':
      return `/s/${route.spaceId}/screen/add`
    case 'block':
      return `/s/${route.spaceId}/screen/${route.blockId}`
    case 'block-data':
      return `/s/${route.spaceId}/screen/${route.blockId}/data`
    case 'templates':
      return `/s/${route.spaceId}/templates`
    case 'ai':
      return `/s/${route.spaceId}/ai`
    case 'messages':
      return `/s/${route.spaceId}/messages`
    case 'photos':
      return `/s/${route.spaceId}/photos`
    case 'members':
      return `/s/${route.spaceId}/members`
    case 'space-settings':
      return `/s/${route.spaceId}/settings`
    case 'connection':
      return `/s/${route.spaceId}/settings/connection`
    case 'rules':
      return `/s/${route.spaceId}/settings/rules`
    case 'not-found':
      return '/'
  }
}

/** 二级页的返回目标；父级不存在时回首页。 */
export function backTarget(route: Route): string | null {
  switch (route.name) {
    case 'spaces':
      return null
    case 'new-space':
    case 'join-space':
    case 'control-settings':
    case 'space':
      return '/'
    case 'server-settings':
    case 'about':
      return '/settings'
    case 'screen':
    case 'screen-add':
    case 'templates':
    case 'ai':
    case 'messages':
    case 'photos':
    case 'members':
    case 'space-settings':
      return `/s/${route.spaceId}`
    case 'block':
      return `/s/${route.spaceId}/screen`
    case 'block-data':
      return `/s/${route.spaceId}/screen/${route.blockId}`
    case 'connection':
    case 'rules':
      return `/s/${route.spaceId}/settings`
    case 'not-found':
      return '/'
  }
}

/** 一级导航 4 项之一；返回 null 的页面隐藏底部导航。 */
export function primaryTab(route: Route): PrimaryTab | null {
  switch (route.name) {
    case 'spaces':
    case 'space':
      return 'spaces'
    case 'templates':
      return 'templates'
    case 'ai':
      return 'ai'
    case 'control-settings':
      return 'settings'
    default:
      return null
  }
}

/** 底部导航固定 4 项；没有空间时模板/造屏落到新建引导。 */
export function tabPath(tab: PrimaryTab, spaceId: string | null): string {
  if (tab === 'settings') return '/settings'
  if (tab === 'spaces') return spaceId ? `/s/${spaceId}` : '/'
  if (!spaceId) return '/new'
  return tab === 'templates' ? `/s/${spaceId}/templates` : `/s/${spaceId}/ai`
}

/** 画布与组件配置有未应用草稿，返回时要拦截一次。 */
export function isDraftRoute(route: Route): boolean {
  return route.name === 'screen' || route.name === 'block'
}

export function routeSpaceId(route: Route): string | null {
  return 'spaceId' in route ? route.spaceId : null
}
