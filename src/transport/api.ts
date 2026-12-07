import type { ScreenSpec } from '../core/model'
import type { AiCompileResult, Intent } from '../ai/types'
import { safeParseAiSpec } from '../ai/validate'

const SESSION_KEY = 'third-screen:cloud:v1'
const SPACE_ID_PATTERN = /^[a-z0-9]{8,32}$/

export interface CloudSession {
  spaceId: string
  token: string
}

export interface PairingInfo {
  code: string
  expiresAt: number
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE
  return typeof configured === 'string' ? configured.trim().replace(/\/+$/, '') : ''
}

function apiUrl(path: string): string {
  return `${getApiBaseUrl()}${path}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readSession(value: unknown): CloudSession | null {
  if (!isRecord(value)) return null

  const spaceId = typeof value.spaceId === 'string' ? value.spaceId : ''
  const token = typeof value.token === 'string' ? value.token : ''
  if (!SPACE_ID_PATTERN.test(spaceId) || token.length < 32 || token.length > 128) return null

  return { spaceId, token }
}

export function loadCloudSession(): CloudSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    return readSession(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveCloudSession(session: CloudSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearCloudSession(): void {
  localStorage.removeItem(SESSION_KEY)
}

/**
 * 优先读 URL 上的 space/token（扫码首次进入），随后落盘并从地址栏移除，
 * 避免令牌留在历史记录与分享链接里。
 */
export function resolveCloudSession(): CloudSession | null {
  try {
    const url = new URL(window.location.href)
    const spaceId = url.searchParams.get('space') ?? ''
    const token = url.searchParams.get('token') ?? ''

    if (SPACE_ID_PATTERN.test(spaceId) && token.length >= 32) {
      const session = { spaceId, token }
      saveCloudSession(session)
      url.searchParams.delete('space')
      url.searchParams.delete('token')
      const search = url.searchParams.toString()
      window.history.replaceState(null, '', `${url.pathname}${search ? `?${search}` : ''}${url.hash}`)
      return session
    }
  } catch {
    // 地址栏解析失败时退回本地会话
  }

  return loadCloudSession()
}

async function postJson(path: string, body: unknown, token?: string): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  try {
    return await fetch(apiUrl(path), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('无法连接云端，请检查网络')
  }
}

function failure(status: number): Error {
  if (status === 401) return new Error('空间令牌无效')
  if (status === 404) return new Error('配对码无效或已过期')
  return new Error('云端服务暂不可用')
}

export async function createSpaceRequest(name: string): Promise<CloudSession> {
  const response = await postJson('/api/spaces', { name })
  if (!response.ok) throw failure(response.status)

  const payload: unknown = await response.json()
  const session = readSession(payload)
  if (!session) throw new Error('云端返回的数据不合法')

  return session
}

export async function joinSpaceRequest(code: string): Promise<CloudSession> {
  const response = await postJson('/api/spaces/join', { code })
  if (!response.ok) throw failure(response.status)

  const payload: unknown = await response.json()
  const session = readSession(payload)
  if (!session) throw new Error('云端返回的数据不合法')

  return session
}

function aiFailure(status: number): Error {
  if (status === 400) return new Error('请换一句更具体的描述')
  if (status === 401) return new Error('空间令牌无效')
  if (status === 422) return new Error('模型返回的屏不合法，已保留上一版（本次已计入配额）')
  if (status === 429) return new Error('本空间生成次数已达上限，请稍后再试')
  if (status === 502) return new Error('模型服务异常，已保留上一版（本次已计入配额）')
  if (status === 503) return new Error('AI 服务暂不可用')
  if (status === 504) return new Error('模型超时，已保留上一版（本次已计入配额）')
  return new Error('AI 造屏失败，请稍后重试')
}

function readIntent(value: unknown): Intent {
  return value === 'action' || value === 'modify' ? value : 'build'
}

export async function compilePromptRequest(
  session: CloudSession,
  prompt: string,
  currentSpec?: ScreenSpec,
): Promise<AiCompileResult> {
  const response = await postJson(
    '/api/ai/compile',
    { spaceId: session.spaceId, prompt, currentSpec },
    session.token,
  )
  if (!response.ok) throw aiFailure(response.status)

  const payload: unknown = await response.json()
  if (!isRecord(payload)) throw new Error('云端返回的数据不合法')

  const intent = readIntent(payload.intent)
  const cached = payload.cached === true
  const remaining = typeof payload.remaining === 'number' ? payload.remaining : undefined
  const message = typeof payload.message === 'string' ? payload.message : undefined

  if (payload.spec === null || intent === 'action') {
    return { intent, spec: null, cached, remaining, message }
  }

  const validated = safeParseAiSpec(payload.spec)
  if (!validated.ok) throw new Error('模型返回的屏不合法，已保留上一版')

  return {
    intent,
    spec: validated.spec,
    title: validated.spec.meta.title,
    cached,
    remaining,
    message,
  }
}

export async function issuePairingCodeRequest(session: CloudSession): Promise<PairingInfo> {
  const response = await postJson(
    `/api/rooms/${encodeURIComponent(session.spaceId)}/code`,
    {},
    session.token,
  )
  if (!response.ok) throw failure(response.status)

  const payload: unknown = await response.json()
  if (!isRecord(payload)) throw new Error('云端返回的数据不合法')

  const code = typeof payload.code === 'string' ? payload.code : ''
  const expiresAt = typeof payload.expiresAt === 'number' ? payload.expiresAt : 0
  if (!/^\d{6}$/.test(code) || expiresAt <= 0) throw new Error('云端返回的数据不合法')

  return { code, expiresAt }
}
