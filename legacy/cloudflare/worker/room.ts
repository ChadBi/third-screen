import type { RoomSnapshot } from '../../src/core/room'
import { createPresetMode, isShareableEvent, normalizeMode, reduceRoom } from '../../src/core/room'
import type { SpaceEvent } from '../../src/core/model'
import { parseClientFrame } from '../../src/core/protocol'
import { safeValidateScreenSpec, spaceEventSchema } from '../../src/core/schema'
import { formatIssues, validateDoc } from '../../src/core/spec/validate'
import {
  applySyncOps,
  emptySyncState,
  normalizeSyncState,
  parseSyncOps,
} from '../../src/core/sync'
import { safeParseAiSpec } from '../../src/ai/validate'
import { checkQuota, parseAiLimits } from '../../src/ai/limits'
import { createSeedEvents, createSeedSpace, createSeedSpec } from '../../src/data/seed'
import { safeEqual } from './crypto'
import type { Env } from './env'
import { empty, json, readJson, unauthorized } from './http'

const CACHE_TTL_MS = 10 * 60_000
const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * 60_000

interface MetaRow {
  [key: string]: SqlStorageValue
  value: string
}

interface StateRow {
  [key: string]: SqlStorageValue
  data: string
}

interface InitPayload {
  spaceId?: string
  name?: string
  token?: string
}

/**
 * 一个 Space 对应一个 Room DO。
 * 事件先落库再广播，WebSocket 采用 Hibernation API，空闲时不计费。
 */
export class Room {
  private ctx: DurableObjectState
  private env: Env

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx
    this.env = env
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
      )
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)',
      )
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)',
      )
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS ai_usage (id INTEGER PRIMARY KEY AUTOINCREMENT, used_at INTEGER NOT NULL)',
      )
      ctx.storage.sql.exec(
        'CREATE TABLE IF NOT EXISTS ai_cache (key TEXT PRIMARY KEY, payload TEXT NOT NULL, expires_at INTEGER NOT NULL)',
      )
    })
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/init' && request.method === 'POST') {
      return this.handleInit(request)
    }

    const token = url.searchParams.get('token') ?? ''
    const expected = this.readToken()

    if (!expected || !safeEqual(token, expected)) {
      return unauthorized()
    }

    if (url.pathname === '/verify') {
      return empty(204)
    }

    if (url.pathname === '/snapshot' && request.method === 'GET') {
      const snapshot = this.loadSnapshot()
      return snapshot ? json(snapshot) : unauthorized()
    }

    if (url.pathname === '/ws' && request.method === 'GET') {
      return this.handleWebSocket(request)
    }

    if (url.pathname === '/ai/prepare' && request.method === 'POST') {
      return this.handleAiPrepare(request)
    }

    if (url.pathname === '/ai/complete' && request.method === 'POST') {
      return this.handleAiComplete(request)
    }

    return json({ error: 'not_found' }, 404)
  }

  /** Hibernation 模式下，消息到达会重新唤醒实例。 */
  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return

    const frame = parseClientFrame(message)
    if (!frame) {
      this.sendError(socket, '事件帧格式不合法')
      return
    }

    // 心跳只用于探测链路，不落库、不广播。
    if (frame.kind === 'ping') {
      try {
        socket.send(JSON.stringify({ kind: 'pong', at: frame.at }))
      } catch {
        // 连接已断开，交给 close 处理
      }
      return
    }

    // P2P 信令：不解析 data（SDP/ICE）、不落库、不校验，按 to 定向转发。
    if (frame.kind === 'signal') {
      const from = this.socketPeerId(socket)
      const out = { kind: 'signal', from, data: frame.data }
      if (typeof frame.to === 'string' && frame.to.length > 0) {
        this.sendToOne(frame.to, out)
      } else {
        this.broadcastToOthers(socket, out)
      }
      return
    }

    // todo / calendar 同步 op：逐字段校验后合并进快照，再广播给所有端（含发送端）。
    if (frame.kind === 'ops') {
      this.handleOps(socket, frame.ops)
      return
    }

    const parsed = spaceEventSchema.safeParse(frame.event)
    if (!parsed.success) {
      this.sendError(socket, '事件内容不合法')
      return
    }

    let event: SpaceEvent = parsed.data
    if (!isShareableEvent(event)) {
      this.sendError(socket, 'private 内容不允许上云')
      return
    }

    // mode / reset 都携带完整屏，必须再次过 AI 白名单，不能只信任客户端。
    if (event.type === 'mode' || event.type === 'reset') {
      const validated = safeParseAiSpec(event.payload.spec)
      if (!validated.ok) {
        this.sendError(socket, `屏幕不符合 AI 边界：${validated.error}`)
        return
      }
      event =
        event.type === 'mode'
          ? { ...event, payload: { ...event.payload, spec: validated.spec } }
          : { ...event, payload: { spec: validated.spec } }
    }

    const snapshot = this.loadSnapshot()
    if (!snapshot) return

    if (snapshot.events.some((item) => item.id === event.id) || this.hasSeen(event.id)) {
      return
    }

    const next = reduceRoom(snapshot, event)
    this.ctx.storage.sql.exec(
      'INSERT INTO state (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
      JSON.stringify(next),
    )
    this.ctx.storage.sql.exec(
      'INSERT OR IGNORE INTO seen (id, created_at) VALUES (?, ?)',
      event.id,
      Date.now(),
    )

    const payload = JSON.stringify({ kind: 'event', event })
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(payload)
      } catch {
        // 单个连接异常不影响其他端
      }
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    const peerId = (socket.deserializeAttachment() as string | null) ?? ''
    this.broadcastToOthers(socket, { kind: 'peer-leave', peer: peerId })
    try {
      socket.close(1000, 'closed')
    } catch {
      // 已关闭则忽略
    }
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    try {
      socket.close(1011, 'error')
    } catch {
      // 已关闭则忽略
    }
  }

  private handleOps(socket: WebSocket, raw: unknown): void {
    const ops = parseSyncOps(raw)
    if (!ops) {
      this.sendError(socket, '同步数据不合法')
      return
    }

    // 文档域只收合法 ScreenDoc：非法文档不得进入空间快照（红线 1）。
    for (const op of ops) {
      if (op.domain !== 'doc') continue
      const json = op.fields.json?.v
      if (typeof json !== 'string') {
        this.sendError(socket, '屏幕文档不合法：缺少 JSON')
        return
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(json)
      } catch {
        this.sendError(socket, '屏幕文档不合法：JSON 无法解析')
        return
      }
      const checked = validateDoc(parsed, { origin: 'manual' })
      if (!checked.ok) {
        this.sendError(socket, `屏幕文档不合法：${formatIssues(checked.issues)}`)
        return
      }
    }

    const snapshot = this.loadSnapshot()
    if (!snapshot) return

    const base = snapshot.sync ?? emptySyncState()
    const nextSync = applySyncOps(base, ops)
    // 全部是重复 op（断线重放）时不落库也不广播，避免无意义流量。
    if (nextSync === base) return

    const next: RoomSnapshot = { ...snapshot, sync: nextSync }
    this.ctx.storage.sql.exec(
      'INSERT INTO state (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
      JSON.stringify(next),
    )

    // 回广播给发送端，客户端据此清空本地待发队列。
    const payload = JSON.stringify({ kind: 'ops', ops, from: this.socketPeerId(socket) })
    for (const target of this.ctx.getWebSockets()) {
      try {
        target.send(payload)
      } catch {
        // 单个连接异常不影响其他端
      }
    }
  }

  private handleInit = async (request: Request): Promise<Response> => {
    if (this.readToken()) return empty(204)

    const payload = await readJson<InitPayload>(request)
    const spaceId = payload?.spaceId?.trim() ?? ''
    const token = payload?.token?.trim() ?? ''
    const name = (payload?.name?.trim() || '共享空间').slice(0, 24)

    if (!/^[a-z0-9]{8,32}$/.test(spaceId) || token.length < 32 || token.length > 128) {
      return json({ error: 'invalid_init' }, 400)
    }

    const now = Date.now()
    const base = createSeedSpace(now)
    const space = { ...base, id: spaceId, name, createdAt: now }
    const spec = createSeedSpec(space)
    const events = createSeedEvents(now)

    if (!safeValidateScreenSpec(spec).ok) {
      return json({ error: 'seed_invalid' }, 500)
    }

    const snapshot: RoomSnapshot = { space, spec, mode: createPresetMode(spec), events, sync: emptySyncState() }

    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'token', token)
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO state (id, data) VALUES (1, ?)', JSON.stringify(snapshot))
    for (const event of events) {
      this.ctx.storage.sql.exec(
        'INSERT OR IGNORE INTO seen (id, created_at) VALUES (?, ?)',
        event.id,
        now,
      )
    }
    this.ctx.storage.sql.exec('DELETE FROM seen WHERE created_at < ?', now - 7 * 24 * 60 * 60_000)

    return empty(201)
  }

  private handleWebSocket(request: Request): Response {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return json({ error: 'upgrade_required' }, 426)
    }

    const snapshot = this.loadSnapshot()
    if (!snapshot) return unauthorized()

    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]
    const peerId = crypto.randomUUID()

    // tags 用于按 peerId 定向查找连接；attachment 存本端 id（Hibernation 唤醒后仍可取）。
    this.ctx.acceptWebSocket(server, [peerId])
    server.serializeAttachment(peerId)

    const others = this.otherPeerIds(server)
    try {
      server.send(JSON.stringify({ kind: 'hello', peer: peerId }))
      server.send(JSON.stringify({ kind: 'peers', peers: others }))
      server.send(JSON.stringify({ kind: 'snapshot', state: snapshot }))
    } catch {
      // 发送失败由 close 处理
    }

    // 通知其他端有新端加入，驱动 mesh 建连。
    this.broadcastToOthers(server, { kind: 'peer-join', peer: peerId })

    return new Response(null, { status: 101, webSocket: client })
  }

  private readToken(): string | null {
    const rows = this.ctx.storage.sql
      .exec<MetaRow>("SELECT value FROM meta WHERE key = 'token'")
      .toArray()
    return rows[0]?.value ?? null
  }

  private loadSnapshot(): RoomSnapshot | null {
    const rows = this.ctx.storage.sql
      .exec<StateRow>('SELECT data FROM state WHERE id = 1')
      .toArray()
    if (!rows[0]) return null

    try {
      const parsed = JSON.parse(rows[0].data) as Omit<RoomSnapshot, 'mode'> & {
        mode?: RoomSnapshot['mode']
        sync?: unknown
      }
      return {
        space: parsed.space,
        spec: parsed.spec,
        mode: normalizeMode(parsed.mode, parsed.spec),
        events: parsed.events,
        sync: normalizeSyncState(parsed.sync),
      }
    } catch {
      return null
    }
  }

  private handleAiPrepare = async (request: Request): Promise<Response> => {
    const payload = await readJson<{ key?: string }>(request)
    const key = payload?.key?.trim() ?? ''
    if (!key || key.length > 200) return json({ error: 'invalid_key' }, 400)

    const now = Date.now()
    this.ctx.storage.sql.exec('DELETE FROM ai_cache WHERE expires_at <= ?', now)
    this.ctx.storage.sql.exec('DELETE FROM ai_usage WHERE used_at < ?', now - DAY_MS)

    const cached = this.ctx.storage.sql
      .exec<{ payload: string }>('SELECT payload FROM ai_cache WHERE key = ? AND expires_at > ?', key, now)
      .toArray()[0]

    if (cached) {
      try {
        return json({ status: 'cached', spec: JSON.parse(cached.payload) })
      } catch {
        this.ctx.storage.sql.exec('DELETE FROM ai_cache WHERE key = ?', key)
      }
    }

    const limits = parseAiLimits(this.env)
    const quota = this.ctx.storage.transactionSync(() => {
      const minute = this.ctx.storage.sql
        .exec<{ count: number }>('SELECT COUNT(*) AS count FROM ai_usage WHERE used_at > ?', now - MINUTE_MS)
        .one().count
      const day = this.ctx.storage.sql
        .exec<{ count: number }>('SELECT COUNT(*) AS count FROM ai_usage WHERE used_at > ?', now - DAY_MS)
        .one().count

      const result = checkQuota(minute, day, limits)
      if (!result.ok) return result

      this.ctx.storage.sql.exec('INSERT INTO ai_usage (used_at) VALUES (?)', now)
      return result
    })

    if (!quota.ok) {
      return json({ error: 'rate_limited', reason: quota.reason }, 429)
    }

    return json({ status: 'ok', remaining: quota.remainingMinute })
  }

  private handleAiComplete = async (request: Request): Promise<Response> => {
    const payload = await readJson<{ key?: string; doc?: unknown }>(request)
    const key = payload?.key?.trim() ?? ''
    if (!key || key.length > 300) return json({ error: 'invalid_key' }, 400)

    const validated = validateDoc(payload?.doc, { origin: 'ai' })
    if (!validated.ok) {
      return json(
        {
          error: 'invalid_doc',
          message: `模型返回的屏不合法：${formatIssues(validated.issues)}`,
          issues: validated.issues,
        },
        422,
      )
    }

    const expiresAt = Date.now() + CACHE_TTL_MS
    this.ctx.storage.sql.exec(
      'INSERT INTO ai_cache (key, payload, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at',
      key,
      JSON.stringify(validated.doc),
      expiresAt,
    )

    return json({ status: 'ok', expiresAt })
  }

  private hasSeen(id: string): boolean {
    const rows = this.ctx.storage.sql
      .exec<{ hit: number }>('SELECT 1 AS hit FROM seen WHERE id = ?', id)
      .toArray()
    return rows.length > 0
  }

  private socketPeerId(socket: WebSocket): string {
    let peerId = socket.deserializeAttachment() as string | null
    if (!peerId) {
      peerId = crypto.randomUUID()
      socket.serializeAttachment(peerId)
    }
    return peerId
  }

  private otherPeerIds(exclude: WebSocket): string[] {
    const ids: string[] = []
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue
      const id = ws.deserializeAttachment() as string | null
      if (id) ids.push(id)
    }
    return ids
  }

  private broadcastToOthers(sender: WebSocket, frame: unknown): void {
    const payload = JSON.stringify(frame)
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === sender) continue
      try {
        ws.send(payload)
      } catch {
        // 单个连接异常不影响其他端
      }
    }
  }

  private sendToOne(targetPeerId: string, frame: unknown): void {
    const payload = JSON.stringify(frame)
    for (const ws of this.ctx.getWebSockets(targetPeerId)) {
      try {
        ws.send(payload)
      } catch {
        // 目标已断开则静默丢弃
      }
    }
  }

  private sendError(socket: WebSocket, message: string): void {
    try {
      socket.send(JSON.stringify({ kind: 'error', message }))
    } catch {
      // 连接已断开则忽略
    }
  }
}
