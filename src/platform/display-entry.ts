import type { StoredDisplayMode } from '../core/display/join'

const MODE_KEY = 'third-screen:display-mode:v1'

/**
 * 显示端的入口状态：本机是否已经做过「单机 / 加入空间」选择。
 * 与云端会话分开存：退出空间只清会话，选择记录仍保留，避免重启又弹一次。
 */
export function loadDisplayMode(): StoredDisplayMode | null {
  try {
    const raw = localStorage.getItem(MODE_KEY)
    return raw === 'single' || raw === 'joined' ? raw : null
  } catch {
    return null
  }
}

export function saveDisplayMode(mode: StoredDisplayMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    // 隐私模式写不进时按本次会话生效，不影响渲染
  }
}

/** 读取地址栏配对码：Web 深链入口用，App 内不依赖任何 /display 路径。 */
export function readJoinCodeFromUrl(): string | null {
  try {
    return new URL(window.location.href).searchParams.get('code')
  } catch {
    return null
  }
}

export function stripJoinCodeFromUrl(): void {
  try {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('code')) return
    url.searchParams.delete('code')
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
  } catch {
    // 地址栏解析失败不影响后续流程
  }
}

/**
 * 加入 / 退出空间后重载：spaceStore 的传输是模块级单例，
 * 重载是唯一能保证「旧连接彻底关掉、新令牌重新握手」的干净路径。
 * App 内就是重载当前页面，不跳转 WebView 里不存在的路径。
 */
export function reloadDisplay(): void {
  stripJoinCodeFromUrl()
  window.location.reload()
}
