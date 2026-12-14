import type { ScreenDoc } from '../core/spec/types'
import { formatIssues, validateDoc } from '../core/spec/validate'
import type { AiCompileResult, AiIssue, Intent } from '../ai/types'
import { isNativeShell } from '../platform/native'

const SESSION_KEY = 'third-screen:cloud:v1'
const SPACE_ID_PATTERN = /^[a-z0-9]{8,32}$/
/**
 * App 的 WebView 同源是 https://localhost，没有 Worker；
 * 未注入 VITE_API_BASE 时回落线上 Worker，否则安装包永远只能单机。
 */
const DEFAULT_NATIVE_API_BASE = 'https://third-screen.chadbi1978.workers.dev'

export interface CloudSession {
  spaceId: string
  token: string
}

export interface PairingInfo {
  code: string
  expiresAt: number
}

export type SpaceApiFailure =
  | 'offline'
  | 'invalid_code'
  | 'unauthorized'
  | 'server'
  | 'invalid_response'

/** 加入空间的可分类失败，界面据此给出不同文案与重试方式。 */
export class SpaceApiError extends Error {
  reason: SpaceApiFailure

  constructor(message: string, reason: SpaceApiFailure) {
    super(message)
    this.name = 'SpaceApiError'
    this.reason = reason
  }
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/\/+$/, '')
  }
  // 开发环境走 Vite 代理；只有打包后的 App 才需要绝对地址
  if (isNativeShell() && !import.meta.env.DEV) return DEFAULT_NATIVE_API_BASE
  return ''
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
    throw new SpaceApiError('无法连接云端，请检查网络', 'offline')
  }
}

function failure(status: number): SpaceApiError {
  if (status === 401) return new SpaceApiError('空间令牌无效', 'unauthorized')
  if (status === 404) return new SpaceApiError('配对码无效或已过期', 'invalid_code')
  return new SpaceApiError('云端服务暂不可用', 'server')
}

function invalidPayload(): SpaceApiError {
  return new SpaceApiError('云端返回的数据不合法', 'invalid_response')
}

export async function createSpaceRequest(name: string): Promise<CloudSession> {
  const response = await postJson('/api/spaces', { name })
  if (!response.ok) throw failure(response.status)

  const payload: unknown = await response.json()
  const session = readSession(payload)
  if (!session) throw invalidPayload()

  return session
}

export async function joinSpaceRequest(code: string): Promise<CloudSession> {
  const response = await postJson('/api/spaces/join', { code })
  if (!response.ok) throw failure(response.status)

  const payload: unknown = await response.json()
  const session = readSession(payload)
  if (!session) throw invalidPayload()

  return session
}

export type LinkProbe = 'ok' | 'invalid' | 'missing' | 'offline' | 'server'

/**
 * 启动时核对持久化的空间令牌：WebSocket 拿不到 HTTP 状态码，
 * 只能先用一次快照请求区分「令牌失效 / 空间不存在 / 网络问题」。
 */
export async function probeSpaceRequest(session: CloudSession): Promise<LinkProbe> {
  let response: Response
  try {
    response = await fetch(
      apiUrl(
        `/api/rooms/${encodeURIComponent(session.spaceId)}/snapshot?token=${encodeURIComponent(session.token)}`,
      ),
      { cache: 'no-store' },
    )
  } catch {
    return 'offline'
  }

  if (response.status === 401) return 'invalid'
  if (response.status === 404) return 'missing'
  if (!response.ok) return 'server'
  return 'ok'
}

export class AiCompileError extends Error {
  status: number
  issues: AiIssue[]

  constructor(message: string, status: number, issues: AiIssue[] = []) {
    super(message)
    this.name = 'AiCompileError'
    this.status = status
    this.issues = issues
  }
}

function readIssues(value: unknown): AiIssue[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.message !== 'string') return []
    const layer = typeof item.layer === 'string' ? item.layer : 'issue'
    const path = Array.isArray(item.path)
      ? item.path.filter((part): part is string | number =>
          typeof part === 'string' || typeof part === 'number',
        )
      : []
    return [{ layer, path, message: item.message }]
  })
}

async function aiFailureFrom(response: Response): Promise<AiCompileError> {
  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    // 非 JSON 错误体按状态码给通用文案
  }

  const message =
    isRecord(payload) && typeof payload.message === 'string'
      ? payload.message
      : aiFailure(response.status).message
  return new AiCompileError(message, response.status, isRecord(payload) ? readIssues(payload.issues) : [])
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
  currentDoc?: ScreenDoc,
): Promise<AiCompileResult> {
  const response = await postJson(
    '/api/ai/compile',
    { spaceId: session.spaceId, prompt, currentDoc },
    session.token,
  )
  if (!response.ok) throw await aiFailureFrom(response)

  const payload: unknown = await response.json()
  if (!isRecord(payload)) throw new Error('云端返回的数据不合法')

  const intent = readIntent(payload.intent)
  const cached = payload.cached === true
  const remaining = typeof payload.remaining === 'number' ? payload.remaining : undefined
  const message = typeof payload.message === 'string' ? payload.message : undefined
  const issues = readIssues(payload.issues)

  if (payload.doc === null || intent === 'action') {
    return { intent, doc: null, cached, remaining, message, issues }
  }

  const validated = validateDoc(payload.doc, { origin: 'ai' })
  if (!validated.ok) {
    throw new AiCompileError(`模型返回的屏不合法：${formatIssues(validated.issues)}`, 422, validated.issues)
  }

  return {
    intent,
    doc: validated.doc,
    title: validated.doc.title,
    cached,
    remaining,
    message,
    issues,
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
