import { randomSixDigitCode } from './crypto'
import { json, readJson } from './http'

interface IssuePayload {
  spaceId?: string
  token?: string
}

interface ResolvePayload {
  code?: string
}

interface CodeRow {
  [key: string]: SqlStorageValue
  space_id: string
  token: string
  expires_at: number
}

const CODE_TTL_MS = 10 * 60_000

/**
 * 全局配对码索引。放在独立 DO 里而不是 KV，避免部署时额外创建命名空间。
 * 配对码是加入凭证，10 分钟过期；换码会作废该空间的旧码。
 */
export class Registry {
  private ctx: DurableObjectState

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS codes (
          code TEXT PRIMARY KEY,
          space_id TEXT NOT NULL,
          token TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        )
      `)
      ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS idx_codes_space ON codes(space_id)')
    })
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/issue' && request.method === 'POST') {
      return this.issue(request)
    }

    if (url.pathname === '/resolve' && request.method === 'POST') {
      return this.resolve(request)
    }

    return json({ error: 'not_found' }, 404)
  }

  private issue = async (request: Request): Promise<Response> => {
    const payload = await readJson<IssuePayload>(request)
    const spaceId = payload?.spaceId?.trim() ?? ''
    const token = payload?.token?.trim() ?? ''

    if (!/^[a-z0-9]{8,32}$/.test(spaceId) || token.length < 32 || token.length > 128) {
      return json({ error: 'invalid_issue' }, 400)
    }

    const now = Date.now()
    this.ctx.storage.sql.exec('DELETE FROM codes WHERE expires_at <= ?', now)
    this.ctx.storage.sql.exec('DELETE FROM codes WHERE space_id = ?', spaceId)

    const expiresAt = now + CODE_TTL_MS

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const code = randomSixDigitCode()
      const result = this.ctx.storage.sql.exec(
        'INSERT OR IGNORE INTO codes (code, space_id, token, expires_at) VALUES (?, ?, ?, ?)',
        code,
        spaceId,
        token,
        expiresAt,
      )

      if (result.rowsWritten > 0) {
        return json({ code, expiresAt })
      }
    }

    return json({ error: 'code_exhausted' }, 503)
  }

  private resolve = async (request: Request): Promise<Response> => {
    const payload = await readJson<ResolvePayload>(request)
    const code = payload?.code?.trim() ?? ''

    if (!/^\d{6}$/.test(code)) {
      return json({ error: 'pairing_code_invalid' }, 404)
    }

    const now = Date.now()
    const rows = this.ctx.storage.sql
      .exec<CodeRow>('SELECT space_id, token, expires_at FROM codes WHERE code = ?', code)
      .toArray()
    const row = rows[0]

    if (!row || row.expires_at <= now) {
      this.ctx.storage.sql.exec('DELETE FROM codes WHERE code = ?', code)
      return json({ error: 'pairing_code_invalid' }, 404)
    }

    return json({ spaceId: row.space_id, token: row.token })
  }
}
