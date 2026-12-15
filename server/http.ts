import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerConfig } from './config'

export type BodyResult = { ok: true; value: unknown } | { ok: false; status: 400 | 413 }

function originHost(origin: string): string {
  try {
    return new URL(origin).host
  } catch {
    return ''
  }
}

/**
 * CORS 白名单：同源始终放行，额外来源由 CORS_ORIGINS 显式配置。
 * 没有 Origin 头的请求（curl、同源 GET、原生请求）不涉及浏览器跨域，直接放行。
 */
export function isOriginAllowed(req: IncomingMessage, config: ServerConfig): boolean {
  const origin = req.headers.origin
  if (!origin) return true

  const normalized = origin.replace(/\/+$/, '')
  if (config.corsOrigins.includes(normalized)) return true

  const host = req.headers.host ?? ''
  return originHost(normalized) !== '' && originHost(normalized) === host
}

/** 写入 CORS 响应头；返回 false 表示该来源不被允许。 */
export function applyCors(
  req: IncomingMessage,
  res: ServerResponse,
  config: ServerConfig,
): boolean {
  const origin = req.headers.origin
  if (!origin) return true
  if (!isOriginAllowed(req, config)) return false

  res.setHeader('access-control-allow-origin', origin)
  res.setHeader('vary', 'origin')
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
  res.setHeader('access-control-allow-headers', 'content-type, authorization')
  res.setHeader('access-control-max-age', '600')
  return true
}

export function sendJson(
  res: ServerResponse,
  status: number,
  data: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
    ...extraHeaders,
  })
  res.end(body)
}

export function sendEmpty(res: ServerResponse, status: number): void {
  res.writeHead(status, { 'content-length': '0' })
  res.end()
}

export function unauthorized(res: ServerResponse): void {
  sendJson(res, 401, { error: 'unauthorized' })
}

/**
 * 读取并解析 JSON，带上限保护：
 * 优先看 Content-Length 直接拒绝，chunked 请求边读边计数，超限停止缓存。
 */
export function readJson(req: IncomingMessage, limit: number): Promise<BodyResult> {
  return new Promise((resolve) => {
    const declared = Number(req.headers['content-length'] ?? '0')
    if (Number.isFinite(declared) && declared > limit) {
      req.resume()
      resolve({ ok: false, status: 413 })
      return
    }

    let size = 0
    let settled = false
    const chunks: Buffer[] = []

    function finish(result: BodyResult): void {
      if (settled) return
      settled = true
      resolve(result)
    }

    req.on('data', (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > limit) {
        chunks.length = 0
        finish({ ok: false, status: 413 })
        req.resume()
        return
      }
      chunks.push(chunk)
    })

    req.on('end', () => {
      if (settled) return
      if (size === 0) {
        finish({ ok: true, value: null })
        return
      }
      try {
        finish({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) })
      } catch {
        finish({ ok: false, status: 400 })
      }
    })

    req.on('error', () => finish({ ok: false, status: 400 }))
  })
}

/** 反向代理后取真实客户端地址；只信任 Caddy 写入的 X-Forwarded-For 首项。 */
export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = req.headers['x-forwarded-for']
  if (trustProxy && typeof forwarded === 'string') {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return req.socket.remoteAddress ?? 'unknown'
}

/** 日志只记录 pathname：query 里的 token 绝不能进日志。 */
export function pathnameOf(url: string): string {
  const index = url.indexOf('?')
  return index === -1 ? url : url.slice(0, index)
}
