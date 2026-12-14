/**
 * 屏端韧性兜底：与懒加载无关的 chunk 错误（例如浏览器直接加载旧入口）
 * 只允许自动刷新一次，避免网络持续不可用时无限重载。
 */

import { logError } from './logger'

const RELOAD_GUARD_KEY = 'third-screen:chunk-reload:v1'
const GUARD_TTL_MS = 30_000

const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'loading chunk',
  'chunkloaderror',
]

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
        ? error
        : ''
  const lower = message.toLowerCase()
  return CHUNK_ERROR_PATTERNS.some((pattern) => lower.includes(pattern))
}

function guardActive(): boolean {
  try {
    return sessionStorage.getItem(RELOAD_GUARD_KEY) === '1'
  } catch {
    // 隐私模式下无法记录，只能放弃自动刷新，交给错误边界
    return true
  }
}

function armGuard(): void {
  try {
    sessionStorage.setItem(RELOAD_GUARD_KEY, '1')
  } catch {
    // 忽略
  }
}

function clearGuardSoon(): void {
  try {
    window.setTimeout(() => {
      try {
        sessionStorage.removeItem(RELOAD_GUARD_KEY)
      } catch {
        // 忽略
      }
    }, GUARD_TTL_MS)
  } catch {
    // 忽略
  }
}

export function installChunkRecovery(): void {
  if (typeof window === 'undefined') return

  const recover = (error: unknown) => {
    if (!isChunkLoadError(error)) return
    logError('chunk', error)
    if (guardActive()) return
    armGuard()
    window.location.reload()
  }

  window.addEventListener('error', (event) => {
    recover(event.error ?? event.message)
  })
  window.addEventListener('unhandledrejection', (event) => {
    recover(event.reason)
  })

  // 刷新后能正常加载时解除守卫，下次仍可自动恢复。
  if (document.readyState === 'complete') clearGuardSoon()
  else window.addEventListener('load', clearGuardSoon, { once: true })
}
