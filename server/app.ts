import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import { WebSocketServer } from 'ws'
import { safeValidateScreenSpec } from '../src/core/schema'
import { createPresetMode } from '../src/core/room'
import type { RoomSnapshot } from '../src/core/room'
import { createSeedEvents, createSeedSpace, createSeedSpec } from '../src/data/seed'
import { handleAiCompile } from './ai'
import type { ServerConfig } from './config'
import {
  applyCors,
  clientIp,
  isOriginAllowed,
  pathnameOf,
  readJson,
  sendEmpty,
  sendJson,
  unauthorized,
} from './http'
import { createLogger } from './logger'
import type { Logger } from './logger'
import { RateLimiter } from './rate-limit'
import { RoomHub } from './room-hub'
import {
  CODE_PATTERN,
  hashToken,
  isTokenShape,
  randomHex,
  randomSixDigitCode,
  SPACE_ID_PATTERN,
} from './security'
import { serveStatic } from './static'
import { Store } from './store'
import { handleWeather } from './weather'

const ROOM_ROUTE = /^\/api\/rooms\/([a-z0-9]{8,32})\/(ws|snapshot|code)$/
const CODE_TTL_MS = 10 * 60_000
const MINUTE_MS = 60_000
const PRUNE_MS = 10 * 60_000

/** 构建时由 esbuild 注入；tsx 直跑源码时回退读取 package.json。 */
function resolveVersion(): string {
  if (typeof __APP_VERSION__ === 'string') return __APP_VERSION__
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    const version = (JSON.parse(raw) as { version?: unknown }).version
    return typeof version === 'string' ? version : 'dev'
  } catch {
    return 'dev'
  }
}

const VERSION = resolveVersion()

export interface App {
  server: HttpServer
  store: Store
  hub: RoomHub
  port: number
  close(): Promise<void>
}

interface RequestContext {
  config: ServerConfig
  store: Store
  hub: RoomHub
  limiter: RateLimiter
  logger: Logger
  publicDir: string
}

function bearerToken(req: IncomingMessage, url: URL): string {
  const header = req.headers.authorization ?? ''
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim()
  return url.searchParams.get('token') ?? ''
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message)
}

/** 6 位码全局唯一；碰撞时重试，最多 20 次（与旧版配额一致）。 */
function withFreshCode<T>(run: (code: string, expiresAt: number) => T): T {
  const expiresAt = Date.now() + CODE_TTL_MS
  let lastError: unknown = null
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      return run(randomSixDigitCode(), expiresAt)
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('code_exhausted')
}

async function createSpace(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: RequestContext,
): Promise<void> {
  const body = await readJson(req, ctx.config.bodyLimitBytes)
  if (!body.ok) {
    sendJson(res, body.status, { error: body.status === 413 ? 'body_too_large' : 'invalid_json' })
    return
  }

  const payload = body.value as { name?: string } | null
  const name = (payload?.name?.trim() || '共享空间').slice(0, 24)
  const spaceId = randomHex(8)
  const token = randomHex(32)
  const now = Date.now()

  const base = createSeedSpace(now)
  const space = { ...base, id: spaceId, name, createdAt: now }
  const spec = createSeedSpec(space)
  const events = createSeedEvents(now)

  if (!safeValidateScreenSpec(spec).ok) {
    sendJson(res, 500, { error: 'seed_invalid' })
    return
  }

  const snapshot: RoomSnapshot = {
    space,
    spec,
    mode: createPresetMode(spec),
    events,
    sync: { lamport: 0, entities: {}, seen: [] },
  }

  try {
    const issued = withFreshCode((code, expiresAt) => {
      ctx.store.createSpace({
        spaceId,
        name,
        tokenHash: hashToken(token),
        snapshot,
        code,
        codeExpiresAt: expiresAt,
        now,
      })
      return { code, expiresAt }
    })

    sendJson(res, 201, { spaceId, token, ...issued })
  } catch {
    sendJson(res, 503, { error: 'code_issue_failed' })
  }
}

async function joinSpace(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: RequestContext,
): Promise<void> {
  const body = await readJson(req, ctx.config.bodyLimitBytes)
  if (!body.ok) {
    sendJson(res, body.status, { error: body.status === 413 ? 'body_too_large' : 'invalid_json' })
    return
  }

  const payload = body.value as { code?: string } | null
  const code = payload?.code?.trim() ?? ''
  if (!CODE_PATTERN.test(code)) {
    sendJson(res, 404, { error: 'pairing_code_invalid' })
    return
  }

  const now = Date.now()
  const resolved = ctx.store.resolveCode(code, now)
  if (!resolved) {
    sendJson(res, 404, { error: 'pairing_code_invalid' })
    return
  }

  // 每次加入签发独立令牌，库中只存哈希；旧令牌不受影响。
  const token = randomHex(32)
  ctx.store.addToken(resolved.spaceId, hashToken(token), now)
  sendJson(res, 200, { spaceId: resolved.spaceId, token })
}

function issueCode(res: ServerResponse, ctx: RequestContext, spaceId: string): void {
  const now = Date.now()
  const issued = withFreshCode((code, expiresAt) => {
    ctx.store.issueCode(spaceId, code, expiresAt, now)
    return { code, expiresAt }
  })
  sendJson(res, 200, issued)
}

function rateLimited(
  res: ServerResponse,
  ctx: RequestContext,
  key: string,
  limit: number,
  ip: string,
): boolean {
  if (ctx.limiter.take(`${key}:${ip}`, limit, MINUTE_MS)) return false
  sendJson(res, 429, { error: 'rate_limited' })
  return true
}

async function route(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: RequestContext,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://server.local')
  const pathname = url.pathname
  const ip = clientIp(req, ctx.config.trustProxy)

  if (pathname === '/health' && req.method === 'GET') {
    sendJson(res, 200, {
      status: 'ok',
      version: VERSION,
      time: new Date().toISOString(),
    })
    return
  }

  if (pathname === '/api/spaces' && req.method === 'POST') {
    if (rateLimited(res, ctx, 'create', ctx.config.createRatePerMinute, ip)) return
    await createSpace(req, res, ctx)
    return
  }

  if (pathname === '/api/spaces/join' && req.method === 'POST') {
    if (rateLimited(res, ctx, 'join', ctx.config.joinRatePerMinute, ip)) return
    await joinSpace(req, res, ctx)
    return
  }

  // 前端现行协议是 /api/ai/compile；/api/ai/complete 作为同义别名保留（旧调用方兼容）。
  if (
    (pathname === '/api/ai/compile' || pathname === '/api/ai/complete') &&
    req.method === 'POST'
  ) {
    if (rateLimited(res, ctx, 'ai', Math.max(30, ctx.config.ai.perMinute * 2), ip)) return
    await handleAiCompile(req, res, url, ctx)
    return
  }

  if (pathname === '/api/v2/weather' && req.method === 'GET') {
    if (rateLimited(res, ctx, 'weather', 120, ip)) return
    await handleWeather(req, res, url)
    return
  }

  const match = ROOM_ROUTE.exec(pathname)
  if (match && SPACE_ID_PATTERN.test(match[1])) {
    const spaceId = match[1]
    const action = match[2]
    const token = bearerToken(req, url)

    if (action === 'ws' && req.method === 'GET') {
      sendJson(res, 426, { error: 'upgrade_required' })
      return
    }

    if (action === 'snapshot' && req.method === 'GET') {
      if (rateLimited(res, ctx, 'api', ctx.config.apiRatePerMinute, ip)) return
      if (!ctx.store.hasRoom(spaceId)) {
        sendJson(res, 404, { error: 'space_not_found' })
        return
      }
      if (!ctx.store.hasToken(spaceId, hashToken(token))) {
        unauthorized(res)
        return
      }
      const snapshot = ctx.store.getSnapshot(spaceId)
      if (!snapshot) {
        sendJson(res, 404, { error: 'space_not_found' })
        return
      }
      sendJson(res, 200, snapshot)
      return
    }

    if (action === 'code' && req.method === 'POST') {
      if (rateLimited(res, ctx, 'api', ctx.config.apiRatePerMinute, ip)) return
      if (!ctx.store.hasRoom(spaceId)) {
        sendJson(res, 404, { error: 'space_not_found' })
        return
      }
      if (!isTokenShape(token) || !ctx.store.hasToken(spaceId, hashToken(token))) {
        unauthorized(res)
        return
      }
      issueCode(res, ctx, spaceId)
      return
    }

    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  if (pathname.startsWith('/api/') || pathname === '/health') {
    sendJson(res, 404, { error: 'not_found' })
    return
  }

  await serveStatic(req, res, pathname, ctx.publicDir)
}

/**
 * 单机全栈入口：同源托管前端 + API + WebSocket。
 * 测试可以传 port=0 让系统分配端口，再用返回的 port 建立真实连接。
 */
export async function startApp(config: ServerConfig): Promise<App> {
  const logger = createLogger(config.logLevel)
  const store = new Store(config.dbFile)
  const hub = new RoomHub(store, logger)
  const limiter = new RateLimiter()

  const ctx: RequestContext = {
    config,
    store,
    hub,
    limiter,
    logger,
    publicDir: config.publicDir,
  }

  const server = createServer((req, res) => {
    const startedAt = Date.now()
    const path = pathnameOf(req.url ?? '/')

    res.on('finish', () => {
      logger.info('http', {
        method: req.method ?? 'GET',
        path,
        status: res.statusCode,
        ms: Date.now() - startedAt,
      })
    })

    void (async () => {
      if (!applyCors(req, res, config)) {
        sendJson(res, 403, { error: 'origin_not_allowed' })
        return
      }

      if (req.method === 'OPTIONS') {
        sendEmpty(res, 204)
        return
      }

      try {
        await route(req, res, ctx)
      } catch (error) {
        logger.error('request failed', {
          path,
          message: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        })
        if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' })
        else res.destroy()
      }
    })()
  })

  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://server.local')
    const match = ROOM_ROUTE.exec(url.pathname)

    function reject(status: number, reason: string): void {
      socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
      socket.destroy()
    }

    if (!match || match[2] !== 'ws') return reject(404, 'Not Found')
    if (!isOriginAllowed(req, config)) return reject(403, 'Forbidden')

    const spaceId = match[1]
    const token = url.searchParams.get('token') ?? ''

    if (!store.hasRoom(spaceId)) return reject(404, 'Not Found')
    if (!isTokenShape(token) || !store.hasToken(spaceId, hashToken(token))) {
      return reject(401, 'Unauthorized')
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      hub.connect(spaceId, ws)
    })
  })

  const pruneTimer = setInterval(() => store.prune(), PRUNE_MS)
  pruneTimer.unref()

  await new Promise<void>((resolve) => {
    server.listen(config.port, config.host, resolve)
  })

  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : config.port
  logger.info('server started', { host: config.host, port, dataDir: config.dataDir })

  return {
    server,
    store,
    hub,
    port,
    async close() {
      clearInterval(pruneTimer)
      hub.closeAll()
      wss.close()
      await new Promise<void>((resolve) => server.close(() => resolve()))
      store.close()
    },
  }
}
