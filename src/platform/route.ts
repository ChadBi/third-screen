import { isNativeShell } from './native'

function pathname(): string {
  if (typeof window === 'undefined') return ''
  return window.location.pathname.replace(/\/+$/, '')
}

/**
 * 显示端判定。
 * App 内不跳转 /display：WebView 里那是一个不存在的静态路径，离线重载会 404；
 * 改为按壳标记直接进入显示端，URL 仍是页面真实地址。
 */
export function isDisplayRoute(): boolean {
  if (isNativeShell()) return true
  return pathname().endsWith('/display')
}
