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
