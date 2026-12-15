import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { RoomSnapshot } from '../src/core/room'
import { checkQuota } from '../src/ai/limits'
import type { AiLimits } from '../src/ai/limits'

interface RoomRow {
  snapshot: string
}

interface CodeRow {
  space_id: string
  expires_at: number
}

interface CacheRow {
  payload: string
}

interface CountRow {
  count: number
}

export type AiPrepareResult =
  | { status: 'cached'; doc: unknown }
  | { status: 'ok'; remaining: number }
  | { status: 'rate_limited'; reason: 'minute' | 'day' }

const DAY_MS = 24 * 60 * 60_000
const SEEN_TTL_MS = 7 * DAY_MS
const AI_CACHE_TTL_MS = 10 * 60_000

/**
 * 单进程 SQLite 存储（WAL）：空间快照、令牌哈希、配对码、事件去重与 AI 配额/缓存。
 * 所有写入都是同步事务，Node 单线程下天然串行，不需要额外锁。
 */
export class Store {
  private db: DatabaseSync

  constructor(file: string) {
    mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec('PRAGMA synchronous = NORMAL')
    this.db.exec('PRAGMA busy_timeout = 5000')
    this.migrate()
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        space_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        snapshot TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tokens (
        space_id TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (space_id, token_hash)
      );
      CREATE TABLE IF NOT EXISTS codes (
        code TEXT PRIMARY KEY,
        space_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_codes_space ON codes(space_id);
      CREATE TABLE IF NOT EXISTS seen (
        space_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (space_id, event_id)
      );
      CREATE TABLE IF NOT EXISTS ai_usage (
        space_id TEXT NOT NULL,
        used_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ai_usage ON ai_usage(space_id, used_at);
      CREATE TABLE IF NOT EXISTS ai_cache (
        space_id TEXT NOT NULL,
        key TEXT NOT NULL,
        payload TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (space_id, key)
      );
    `)
  }

  close(): void {
    try {
      this.db.close()
    } catch {
      // 已关闭则忽略
    }
  }

  private transaction<T>(run: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = run()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  createSpace(input: {
    spaceId: string
    name: string
    tokenHash: string
    snapshot: RoomSnapshot
    code: string
    codeExpiresAt: number
    now: number
  }): void {
    this.transaction(() => {
      this.db
        .prepare(
          'INSERT INTO rooms (space_id, name, snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(input.spaceId, input.name, JSON.stringify(input.snapshot), input.now, input.now)
      this.db
        .prepare('INSERT INTO tokens (space_id, token_hash, created_at) VALUES (?, ?, ?)')
        .run(input.spaceId, input.tokenHash, input.now)
      this.db
        .prepare('INSERT INTO codes (code, space_id, expires_at) VALUES (?, ?, ?)')
        .run(input.code, input.spaceId, input.codeExpiresAt)
    })
  }

  hasRoom(spaceId: string): boolean {
    const row = this.db.prepare('SELECT 1 AS hit FROM rooms WHERE space_id = ?').get(spaceId)
    return row !== undefined
  }

  hasToken(spaceId: string, tokenHash: string): boolean {
    const row = this.db
      .prepare('SELECT 1 AS hit FROM tokens WHERE space_id = ? AND token_hash = ?')
      .get(spaceId, tokenHash)
    return row !== undefined
  }

  addToken(spaceId: string, tokenHash: string, now: number): void {
    this.db
      .prepare('INSERT OR IGNORE INTO tokens (space_id, token_hash, created_at) VALUES (?, ?, ?)')
      .run(spaceId, tokenHash, now)
  }

  getSnapshot(spaceId: string): RoomSnapshot | null {
    const row = this.db.prepare('SELECT snapshot FROM rooms WHERE space_id = ?').get(spaceId) as
      RoomRow | undefined
    if (!row) return null

    try {
      return JSON.parse(row.snapshot) as RoomSnapshot
    } catch {
      return null
    }
  }

  saveSnapshot(spaceId: string, snapshot: RoomSnapshot, now = Date.now()): void {
    this.db
      .prepare('UPDATE rooms SET snapshot = ?, updated_at = ? WHERE space_id = ?')
      .run(JSON.stringify(snapshot), now, spaceId)
  }

  issueCode(spaceId: string, code: string, expiresAt: number, now: number): void {
    this.transaction(() => {
      this.db.prepare('DELETE FROM codes WHERE expires_at <= ?').run(now)
      // 换码会作废该空间的旧码，与 Cloudflare 版行为一致。
      this.db.prepare('DELETE FROM codes WHERE space_id = ?').run(spaceId)
      this.db
        .prepare('INSERT INTO codes (code, space_id, expires_at) VALUES (?, ?, ?)')
        .run(code, spaceId, expiresAt)
    })
  }

  resolveCode(code: string, now: number): { spaceId: string } | null {
    const row = this.db
      .prepare('SELECT space_id, expires_at FROM codes WHERE code = ?')
      .get(code) as CodeRow | undefined

    if (!row) return null
    if (row.expires_at <= now) {
      this.db.prepare('DELETE FROM codes WHERE code = ?').run(code)
      return null
    }
    return { spaceId: row.space_id }
  }

  hasSeen(spaceId: string, eventId: string): boolean {
    const row = this.db
      .prepare('SELECT 1 AS hit FROM seen WHERE space_id = ? AND event_id = ?')
      .get(spaceId, eventId)
    return row !== undefined
  }

  markSeen(spaceId: string, eventId: string, now: number): void {
    this.db
      .prepare('INSERT OR IGNORE INTO seen (space_id, event_id, created_at) VALUES (?, ?, ?)')
      .run(spaceId, eventId, now)
  }

  /** 命中缓存不计配额；未命中先原子地占一次配额，再回源模型。 */
  prepareAi(spaceId: string, key: string, limits: AiLimits, now = Date.now()): AiPrepareResult {
    this.db.prepare('DELETE FROM ai_cache WHERE expires_at <= ?').run(now)
    this.db.prepare('DELETE FROM ai_usage WHERE used_at < ?').run(now - DAY_MS)

    const cached = this.db
      .prepare('SELECT payload FROM ai_cache WHERE space_id = ? AND key = ? AND expires_at > ?')
      .get(spaceId, key, now) as CacheRow | undefined

    if (cached) {
      try {
        return { status: 'cached', doc: JSON.parse(cached.payload) }
      } catch {
        this.db.prepare('DELETE FROM ai_cache WHERE space_id = ? AND key = ?').run(spaceId, key)
      }
    }

    return this.transaction(() => {
      const minute = (
        this.db
          .prepare('SELECT COUNT(*) AS count FROM ai_usage WHERE space_id = ? AND used_at > ?')
          .get(spaceId, now - 60_000) as unknown as CountRow
      ).count
      const day = (
        this.db
          .prepare('SELECT COUNT(*) AS count FROM ai_usage WHERE space_id = ? AND used_at > ?')
          .get(spaceId, now - DAY_MS) as unknown as CountRow
      ).count

      const quota = checkQuota(minute, day, limits)
      if (!quota.ok) return { status: 'rate_limited', reason: quota.reason }

      this.db.prepare('INSERT INTO ai_usage (space_id, used_at) VALUES (?, ?)').run(spaceId, now)
      return { status: 'ok', remaining: quota.remainingMinute }
    })
  }

  completeAi(spaceId: string, key: string, doc: unknown, now = Date.now()): number {
    const expiresAt = now + AI_CACHE_TTL_MS
    this.db
      .prepare(
        `INSERT INTO ai_cache (space_id, key, payload, expires_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(space_id, key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at`,
      )
      .run(spaceId, key, JSON.stringify(doc), expiresAt)
    return expiresAt
  }

  /** 定期清理过期配对码、事件去重表与 AI 用量，避免单机长期运行后膨胀。 */
  prune(now = Date.now()): void {
    this.transaction(() => {
      this.db.prepare('DELETE FROM codes WHERE expires_at <= ?').run(now)
      this.db.prepare('DELETE FROM seen WHERE created_at < ?').run(now - SEEN_TTL_MS)
      this.db.prepare('DELETE FROM ai_cache WHERE expires_at <= ?').run(now)
      this.db.prepare('DELETE FROM ai_usage WHERE used_at < ?').run(now - DAY_MS)
    })
  }

  spaceCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM rooms').get() as unknown as CountRow
    return row.count
  }
}
