/**
 * 自定义 Worker 地址的校验与文案（纯函数）。
 * 地址只存本机设置，不进 ScreenDoc、不同步、不导出（D086）。
 */

export type ApiBaseIssue =
  | 'empty'
  | 'too_long'
  | 'invalid_url'
  | 'not_https'
  | 'has_path'
  | 'has_credentials'

export type ApiBaseCheck =
  | { ok: true; base: string }
  | { ok: false; issue: ApiBaseIssue; message: string }

export interface HealthInfo {
  status: string
  version: string
}

export type ApiBaseProbe =
  | { kind: 'ok'; version: string; latencyMs: number }
  | { kind: 'unhealthy'; version: string; status: string }
  | { kind: 'http'; status: number }
  | { kind: 'invalid_response' }
  | { kind: 'timeout' }
  | { kind: 'unreachable' }

export type SessionProbeLink = 'ok' | 'invalid' | 'missing' | 'offline' | 'server'

export const API_BASE_MAX_LENGTH = 200
export const API_BASE_TIMEOUT_MS = 6_000

/** 本机回环允许 HTTP，方便本地联调；其余一律要求 HTTPS。 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

function invalid(issue: ApiBaseIssue, message: string): ApiBaseCheck {
  return { ok: false, issue, message }
}

export function normalizeApiBase(raw: string): ApiBaseCheck {
  const value = raw.trim()
  if (!value) return invalid('empty', '请输入服务器地址，或留空恢复默认')
  if (value.length > API_BASE_MAX_LENGTH) {
    return invalid('too_long', `地址太长，最多 ${API_BASE_MAX_LENGTH} 个字符`)
  }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return invalid('invalid_url', '地址格式不对，示例：https://your-worker.workers.dev')
  }

  if (url.username || url.password) {
    return invalid('has_credentials', '地址里不要带用户名或密码')
  }

  const loopback = LOOPBACK_HOSTS.has(url.hostname.toLowerCase())
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    return invalid('not_https', '只支持 HTTPS 地址（本机 localhost 调试可用 HTTP）')
  }

  if (url.pathname !== '' && url.pathname !== '/') {
    return invalid('has_path', '只填服务器域名，不要带路径')
  }
  if (url.search || url.hash) {
    return invalid('has_path', '地址里不要带查询参数或 #')
  }

  return { ok: true, base: url.origin }
}

export function readHealthPayload(value: unknown): HealthInfo | null {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const status = typeof record.status === 'string' ? record.status : ''
  const version = typeof record.version === 'string' ? record.version : ''
  if (!version) return null

  return { status, version }
}

export function probeMessage(probe: ApiBaseProbe): string {
  if (probe.kind === 'ok') return `可达 · 版本 ${probe.version} · ${probe.latencyMs}ms`
  if (probe.kind === 'unhealthy') return `服务器在线但不健康（状态 ${probe.status}，版本 ${probe.version}）`
  if (probe.kind === 'http') return `服务器返回 HTTP ${probe.status}，请确认这是第三块屏的 Worker 地址`
  if (probe.kind === 'invalid_response') return '这个地址不是第三块屏 Worker：/health 返回内容不合法'
  if (probe.kind === 'timeout') return `连接超时：${API_BASE_TIMEOUT_MS / 1000} 秒内没有响应`
  return '无法连接：请确认地址正确、Worker 已部署且网络可达'
}

/** 切换地址后令牌校验的结论：只有 invalid / missing 需要重新配对。 */
export function describeSessionSwitch(link: SessionProbeLink): {
  rejoin: boolean
  message: string
} {
  if (link === 'ok') return { rejoin: false, message: '服务器地址已切换，已重新连接' }
  if (link === 'invalid') {
    return {
      rejoin: true,
      message: '服务器地址已切换，但当前空间令牌在这台服务器上无效；请重新加入空间（用新的配对码）。',
    }
  }
  if (link === 'missing') {
    return {
      rejoin: true,
      message: '服务器地址已切换，但这台服务器上找不到当前空间；请让控制端重新创建空间，再用新配对码加入。',
    }
  }
  if (link === 'offline') {
    return { rejoin: false, message: '服务器地址已保存，但暂时连不上；请检查地址、网络与 Worker 部署后重试。' }
  }
  return { rejoin: false, message: '服务器地址已保存，但服务暂不可用；请确认 Worker 已部署且前后端版本一致。' }
}
