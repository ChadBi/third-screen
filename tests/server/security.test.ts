import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../../server/config'
import { RateLimiter } from '../../server/rate-limit'
import { hashToken } from '../../server/security'
import { createSpace, postJson, startTestServer } from './helpers'
import type { TestServer } from './helpers'

let server: TestServer | null = null

afterEach(async () => {
  await server?.close()
  server = null
})

describe('令牌与配对码安全', () => {
  it('数据库只保存令牌哈希，不保存明文', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)

    const db = new DatabaseSync(join(server.dir, 'data', 'third-screen.db'))
    try {
      const rows = db.prepare('SELECT token_hash FROM tokens').all() as Array<{
        token_hash: string
      }>
      const expected = createHash('sha256').update(session.token).digest('hex')
      expect(rows).toHaveLength(1)
      expect(rows[0]?.token_hash).toBe(expected)
      expect(rows[0]?.token_hash).not.toBe(session.token)
    } finally {
      db.close()
    }
  })

  it('过期配对码不能再加入', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)

    const db = new DatabaseSync(join(server.dir, 'data', 'third-screen.db'))
    try {
      db.prepare('UPDATE codes SET expires_at = ? WHERE code = ?').run(
        Date.now() - 1000,
        session.code,
      )
    } finally {
      db.close()
    }

    const response = await postJson(server.base, '/api/spaces/join', { code: session.code })
    expect(response.status).toBe(404)
  })
})

describe('限流与配置', () => {
  it('滑动窗口按 key 计数并清理过期窗口', () => {
    const limiter = new RateLimiter()
    const start = 1_000_000

    expect(limiter.take('a', 2, 60_000, start)).toBe(true)
    expect(limiter.take('a', 2, 60_000, start + 1)).toBe(true)
    expect(limiter.take('a', 2, 60_000, start + 2)).toBe(false)
    expect(limiter.take('b', 2, 60_000, start + 3)).toBe(true)

    // 窗口滑过后重新放行。
    expect(limiter.take('a', 2, 60_000, start + 60_001)).toBe(true)

    limiter.prune(start + 200_000, 60_000)
    expect(limiter.size()).toBe(0)
  })

  it('配置默认值、CORS 与生产环境禁用 mock', () => {
    const config = loadConfig({})
    expect(config.port).toBe(8788)
    expect(config.bodyLimitBytes).toBe(128 * 1024)
    expect(config.ai.mock).toBe(false)

    const custom = loadConfig({
      PORT: '9000',
      CORS_ORIGINS: 'https://a.example, https://b.example/',
      AI_MOCK: '1',
      ENVIRONMENT: 'production',
      AI_BASE_URL: 'https://api.example/v1/',
      AI_MODEL: 'm',
      AI_API_KEY: 'secret',
    })
    expect(custom.port).toBe(9000)
    expect(custom.corsOrigins).toEqual(['https://a.example', 'https://b.example'])
    expect(custom.ai.baseUrl).toBe('https://api.example/v1')
    // 生产环境保护：不因为误设 AI_MOCK 就走假数据。
    expect(custom.ai.mock).toBe(false)

    expect(loadConfig({ AI_MOCK: '1', ENVIRONMENT: 'staging' }).ai.mock).toBe(true)
  })

  it('hashToken 稳定且不可逆', () => {
    const token = 'a'.repeat(64)
    expect(hashToken(token)).toBe(hashToken(token))
    expect(hashToken(token)).toHaveLength(64)
    expect(hashToken(token)).not.toContain(token)
  })
})
