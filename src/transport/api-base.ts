import { API_BASE_TIMEOUT_MS, normalizeApiBase, readHealthPayload } from '../core/api-base'
import type { ApiBaseProbe } from '../core/api-base'

const OVERRIDE_KEY = 'third-screen:api-base:v1'

/** 只依赖最小存储接口，Node 单测可以传内存实现。 */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ProbeOptions {
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>
  timeoutMs?: number
}

function browserStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '')
}

/** 本机覆盖地址；损坏或不合法的旧值直接清掉，避免把坏地址带上线。 */
export function readApiBaseOverride(store: KeyValueStore | null = browserStorage()): string | null {
  if (!store) return null

  try {
    const raw = store.getItem(OVERRIDE_KEY)
    if (!raw) return null

    const checked = normalizeApiBase(raw)
    if (!checked.ok) {
      store.removeItem(OVERRIDE_KEY)
      return null
    }
    return checked.base
  } catch {
    return null
  }
}

export function writeApiBaseOverride(
  base: string | null,
  store: KeyValueStore | null = browserStorage(),
): void {
  if (!store) return

  try {
    if (base === null) store.removeItem(OVERRIDE_KEY)
    else store.setItem(OVERRIDE_KEY, base)
  } catch {
    // 隐私模式写不进：本次会话仍用内存里的值，下次打开回退默认
  }
}

/** 打包时注入的地址；Web 构建留空，默认与页面同源。 */
export function buildTimeApiBase(): string {
  const configured: unknown = import.meta.env.VITE_API_BASE
  if (typeof configured === 'string' && configured.trim()) {
    return stripTrailingSlash(configured.trim())
  }
  return ''
}

/** 优先级：本机设置 > 打包注入 > 同源。 */
export function resolveApiBase(override: string | null, buildBase: string): string {
  return override ?? buildBase
}

export function getApiBaseUrl(): string {
  return resolveApiBase(readApiBaseOverride(), buildTimeApiBase())
}

/** 设置页要如实说明「默认」到底指向哪里。 */
export function defaultApiBaseLabel(): string {
  return buildTimeApiBase() || '与页面同源'
}

/** 保存前探测 /health：区分可达、超时、HTTP 错误与「不是这个服务器」。 */
export async function probeApiBase(
  base: string,
  options: ProbeOptions = {},
): Promise<ApiBaseProbe> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') return { kind: 'unreachable' }

  const timeoutMs = options.timeoutMs ?? API_BASE_TIMEOUT_MS
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  const startedAt = Date.now()

  try {
    const response = await fetchImpl(`${base}/health`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: controller?.signal,
    })

    if (!response.ok) return { kind: 'http', status: response.status }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      return { kind: 'invalid_response' }
    }

    const info = readHealthPayload(payload)
    if (!info) return { kind: 'invalid_response' }
    if (info.status !== 'ok') {
      return { kind: 'unhealthy', status: info.status, version: info.version }
    }

    return { kind: 'ok', version: info.version, latencyMs: Date.now() - startedAt }
  } catch {
    return controller?.signal.aborted ? { kind: 'timeout' } : { kind: 'unreachable' }
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}
