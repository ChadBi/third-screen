import { request } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { createSpace, postJson, startTestServer } from './helpers'
import type { TestServer } from './helpers'

let server: TestServer | null = null

afterEach(async () => {
  await server?.close()
  server = null
})

function getRaw(base: string, path: string): Promise<{ status: number; body: string }> {
  const url = new URL(base)
  return new Promise((resolve, reject) => {
    const req = request({ hostname: url.hostname, port: url.port, path, method: 'GET' }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        body += chunk
      })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
    })
    req.on('error', reject)
    req.end()
  })
}

describe('健康检查与空间接口', () => {
  it('/health 返回版本与时间', async () => {
    server = await startTestServer()
    const response = await fetch(`${server.base}/health`)
    expect(response.status).toBe(200)

    const payload = (await response.json()) as { status: string; version: string; time: string }
    expect(payload.status).toBe('ok')
    expect(typeof payload.version).toBe('string')
    expect(Number.isNaN(Date.parse(payload.time))).toBe(false)
  })

  it('创建空间返回 spaceId / token / 6 位码', async () => {
    server = await startTestServer()
    const response = await postJson(server.base, '/api/spaces', { name: '  客厅  ' })
    expect(response.status).toBe(201)

    const payload = (await response.json()) as {
      spaceId: string
      token: string
      code: string
      expiresAt: number
    }
    expect(payload.spaceId).toMatch(/^[a-z0-9]{8,32}$/)
    expect(payload.token).toMatch(/^[a-f0-9]{64}$/)
    expect(payload.code).toMatch(/^\d{6}$/)
    expect(payload.expiresAt).toBeGreaterThan(Date.now())
  })

  it('6 位配对码可加入同一空间，且每次签发独立令牌', async () => {
    server = await startTestServer()
    const owner = await createSpace(server.base)

    const first = await postJson(server.base, '/api/spaces/join', { code: owner.code })
    expect(first.status).toBe(200)
    const firstSession = (await first.json()) as { spaceId: string; token: string }
    expect(firstSession.spaceId).toBe(owner.spaceId)
    expect(firstSession.token).not.toBe(owner.token)

    const second = await postJson(server.base, '/api/spaces/join', { code: owner.code })
    const secondSession = (await second.json()) as { token: string }
    expect(secondSession.token).not.toBe(firstSession.token)

    // 新令牌与所有者令牌都能读快照。
    for (const token of [owner.token, firstSession.token, secondSession.token]) {
      const snapshot = await fetch(
        `${server.base}/api/rooms/${owner.spaceId}/snapshot?token=${token}`,
      )
      expect(snapshot.status).toBe(200)
    }
  })

  it('非法或过期配对码返回 404', async () => {
    server = await startTestServer()
    expect((await postJson(server.base, '/api/spaces/join', { code: '000000' })).status).toBe(404)
    expect((await postJson(server.base, '/api/spaces/join', { code: 'abcdef' })).status).toBe(404)
  })

  it('快照需要有效令牌，未知空间返回 404', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)

    const ok = await fetch(
      `${server.base}/api/rooms/${session.spaceId}/snapshot?token=${session.token}`,
    )
    expect(ok.status).toBe(200)
    const snapshot = (await ok.json()) as {
      space: { id: string }
      spec: { version: string }
      mode: unknown
      events: unknown[]
      sync: { lamport: number }
    }
    expect(snapshot.space.id).toBe(session.spaceId)
    expect(snapshot.spec.version).toBe('1.0')
    expect(snapshot.mode).toBeTruthy()
    expect(snapshot.events.length).toBeGreaterThan(0)
    expect(snapshot.sync.lamport).toBe(0)

    const invalid = await fetch(
      `${server.base}/api/rooms/${session.spaceId}/snapshot?token=${'a'.repeat(64)}`,
    )
    expect(invalid.status).toBe(401)

    const missing = await fetch(
      `${server.base}/api/rooms/${'z'.repeat(16)}/snapshot?token=${session.token}`,
    )
    expect(missing.status).toBe(404)
  })

  it('换配对码会作废旧码', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)

    const issued = await postJson(
      server.base,
      `/api/rooms/${session.spaceId}/code`,
      {},
      session.token,
    )
    expect(issued.status).toBe(200)
    const next = (await issued.json()) as { code: string; expiresAt: number }
    expect(next.code).toMatch(/^\d{6}$/)

    const oldCode = await postJson(server.base, '/api/spaces/join', { code: session.code })
    expect(oldCode.status).toBe(404)

    const newCode = await postJson(server.base, '/api/spaces/join', { code: next.code })
    expect(newCode.status).toBe(200)

    const unauthorized = await postJson(
      server.base,
      `/api/rooms/${session.spaceId}/code`,
      {},
      'f'.repeat(64),
    )
    expect(unauthorized.status).toBe(401)
  })

  it('请求体超过上限返回 413', async () => {
    server = await startTestServer({ BODY_LIMIT_BYTES: '1024' })
    const response = await postJson(server.base, '/api/spaces', {
      name: 'x'.repeat(4096),
    })
    expect(response.status).toBe(413)
  })

  it('创建空间按 IP 限流', async () => {
    server = await startTestServer({ CREATE_RATE_PER_MIN: '1' })
    expect((await postJson(server.base, '/api/spaces', { name: 'a' })).status).toBe(201)
    expect((await postJson(server.base, '/api/spaces', { name: 'b' })).status).toBe(429)
  })

  it('未知 API 返回 404，非 POST 返回 405', async () => {
    server = await startTestServer()
    expect((await fetch(`${server.base}/api/unknown`)).status).toBe(404)

    const session = await createSpace(server.base)
    const response = await fetch(
      `${server.base}/api/rooms/${session.spaceId}/code?token=${session.token}`,
    )
    expect(response.status).toBe(405)
  })
})

describe('CORS 白名单', () => {
  it('同源放行并回显 Origin', async () => {
    server = await startTestServer()
    const origin = server.base
    const response = await fetch(`${server.base}/health`, { headers: { origin } })
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe(origin)
  })

  it('未列入白名单的跨域来源被拒绝', async () => {
    server = await startTestServer()
    const response = await fetch(`${server.base}/health`, {
      headers: { origin: 'https://evil.example' },
    })
    expect(response.status).toBe(403)
  })

  it('CORS_ORIGINS 显式放行原生壳来源', async () => {
    server = await startTestServer({ CORS_ORIGINS: 'https://localhost,capacitor://localhost' })
    const response = await fetch(`${server.base}/health`, {
      headers: { origin: 'capacitor://localhost' },
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
  })
})

describe('前端静态托管', () => {
  it('根路径、资源缓存与 SPA 回退', async () => {
    server = await startTestServer(
      {},
      {
        'index.html': '<!doctype html><title>第三块屏</title>',
        'assets/app-abc123.js': 'console.log(1)',
      },
    )

    const root = await fetch(`${server.base}/`)
    expect(root.status).toBe(200)
    expect(await root.text()).toContain('第三块屏')
    expect(root.headers.get('cache-control')).toBe('no-cache')

    const asset = await fetch(`${server.base}/assets/app-abc123.js`)
    expect(asset.status).toBe(200)
    expect(asset.headers.get('content-type')).toContain('text/javascript')
    expect(asset.headers.get('cache-control')).toContain('immutable')

    const spa = await fetch(`${server.base}/display`)
    expect(spa.status).toBe(200)
    expect(await spa.text()).toContain('第三块屏')

    const missing = await fetch(`${server.base}/assets/missing.js`)
    expect(missing.status).toBe(404)
  })

  it('拒绝路径穿越', async () => {
    server = await startTestServer({}, { 'index.html': '<h1>ok</h1>' })
    const traversal = await getRaw(server.base, '/%2e%2e/%2e%2e/package.json')
    expect([403, 404]).toContain(traversal.status)
  })
})
