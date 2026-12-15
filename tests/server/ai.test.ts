import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { mockCompileRaw } from '../../src/ai/mock'
import { createSpace, postJson, startTestServer } from './helpers'
import type { TestServer } from './helpers'

let server: TestServer | null = null

afterEach(async () => {
  await server?.close()
  server = null
})

async function startUpstream(): Promise<{
  base: string
  calls: Array<{ authorization?: string; body: Record<string, unknown> }>
  close(): Promise<void>
}> {
  const calls: Array<{ authorization?: string; body: Record<string, unknown> }> = []
  const upstream = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      const body = JSON.parse(raw) as Record<string, unknown>
      calls.push({ authorization: req.headers.authorization, body })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          choices: [{ message: { content: mockCompileRaw('做一个大时钟') } }],
        }),
      )
    })
  })

  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  const port = (upstream.address() as AddressInfo).port

  return {
    base: `http://127.0.0.1:${port}/v1`,
    calls,
    close: () => new Promise<void>((resolve) => upstream.close(() => resolve())),
  }
}

describe('AI 造屏接口', () => {
  it('mock 模式生成并缓存，字段与前端一致', async () => {
    server = await startTestServer({ AI_MOCK: '1' })
    const session = await createSpace(server.base)

    const first = await postJson(
      server.base,
      '/api/ai/compile',
      { spaceId: session.spaceId, prompt: '做一个大时钟，显示日期和星期' },
      session.token,
    )
    expect(first.status).toBe(200)
    const firstPayload = (await first.json()) as {
      intent: string
      doc: { version: string; title: string }
      title: string
      cached: boolean
      remaining: number
    }
    expect(firstPayload.intent).toBe('build')
    expect(firstPayload.doc.version).toBe('2.0')
    expect(firstPayload.title).toBe(firstPayload.doc.title)
    expect(firstPayload.cached).toBe(false)
    expect(typeof firstPayload.remaining).toBe('number')

    const second = await postJson(
      server.base,
      '/api/ai/compile',
      { spaceId: session.spaceId, prompt: '做一个大时钟，显示日期和星期' },
      session.token,
    )
    const secondPayload = (await second.json()) as { cached: boolean; doc: { version: string } }
    expect(secondPayload.cached).toBe(true)
    expect(secondPayload.doc.version).toBe('2.0')
  })

  it('动作类输入不生成屏', async () => {
    server = await startTestServer({ AI_MOCK: '1' })
    const session = await createSpace(server.base)

    const response = await postJson(
      server.base,
      '/api/ai/compile',
      { spaceId: session.spaceId, prompt: '晚安' },
      session.token,
    )
    expect(response.status).toBe(200)

    const payload = (await response.json()) as { intent: string; doc: unknown; message: string }
    expect(payload.intent).toBe('action')
    expect(payload.doc).toBeNull()
    expect(payload.message).toContain('不生成新屏')
  })

  it('/api/ai/complete 作为同义别名可用', async () => {
    server = await startTestServer({ AI_MOCK: '1' })
    const session = await createSpace(server.base)

    const response = await postJson(
      server.base,
      '/api/ai/complete',
      { spaceId: session.spaceId, prompt: '做一个日历' },
      session.token,
    )
    expect(response.status).toBe(200)
    expect(((await response.json()) as { doc: { version: string } }).doc.version).toBe('2.0')
  })

  it('modify 走前后对比并让目标字段真正变化', async () => {
    server = await startTestServer({ AI_MOCK: '1' })
    const session = await createSpace(server.base)

    const built = await postJson(
      server.base,
      '/api/ai/compile',
      { spaceId: session.spaceId, prompt: '做一个大时钟' },
      session.token,
    )
    const currentDoc = ((await built.json()) as { doc: { title: string; blocks: unknown[] } }).doc

    const modified = await postJson(
      server.base,
      '/api/ai/compile',
      {
        spaceId: session.spaceId,
        prompt: '把标题改成欢迎回家',
        currentDoc,
      },
      session.token,
    )
    expect(modified.status).toBe(200)

    const payload = (await modified.json()) as {
      intent: string
      doc: { title: string; blocks: unknown[] }
    }
    expect(payload.intent).toBe('modify')
    expect(payload.doc.title).toBe('欢迎回家')
    expect(payload.doc.blocks).toHaveLength(currentDoc.blocks.length)
  })

  it('令牌、空间与 prompt 校验', async () => {
    server = await startTestServer({ AI_MOCK: '1' })
    const session = await createSpace(server.base)

    expect(
      (
        await postJson(
          server.base,
          '/api/ai/compile',
          { spaceId: session.spaceId, prompt: '做一个时钟' },
          'f'.repeat(64),
        )
      ).status,
    ).toBe(401)

    expect(
      (await postJson(server.base, '/api/ai/compile', { spaceId: 'bad', prompt: '时钟' })).status,
    ).toBe(400)

    expect(
      (
        await postJson(
          server.base,
          '/api/ai/compile',
          { spaceId: session.spaceId, prompt: '' },
          session.token,
        )
      ).status,
    ).toBe(400)

    expect(
      (
        await postJson(
          server.base,
          '/api/ai/compile',
          { spaceId: session.spaceId, prompt: 'x'.repeat(201) },
          session.token,
        )
      ).status,
    ).toBe(400)
  })

  it('未配置模型时返回 503 ai_unconfigured', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)

    const response = await postJson(
      server.base,
      '/api/ai/compile',
      { spaceId: session.spaceId, prompt: '做一个时钟' },
      session.token,
    )
    expect(response.status).toBe(503)
    expect(((await response.json()) as { error: string }).error).toBe('ai_unconfigured')
  })

  it('按空间配额限流，缓存命中不计配额', async () => {
    server = await startTestServer({ AI_MOCK: '1', AI_RATE_PER_MIN: '1' })
    const session = await createSpace(server.base)

    expect(
      (
        await postJson(
          server.base,
          '/api/ai/compile',
          { spaceId: session.spaceId, prompt: '做一个时钟' },
          session.token,
        )
      ).status,
    ).toBe(200)

    // 相同 prompt 命中缓存，不消耗第二次配额。
    expect(
      (
        await postJson(
          server.base,
          '/api/ai/compile',
          { spaceId: session.spaceId, prompt: '做一个时钟' },
          session.token,
        )
      ).status,
    ).toBe(200)

    const limited = await postJson(
      server.base,
      '/api/ai/compile',
      { spaceId: session.spaceId, prompt: '做一个日历' },
      session.token,
    )
    expect(limited.status).toBe(429)
    expect(((await limited.json()) as { error: string }).error).toBe('rate_limited')
  })

  it('真实代理路径转发 AI_BASE_URL / AI_MODEL / AI_API_KEY', async () => {
    const upstream = await startUpstream()
    server = await startTestServer({
      AI_BASE_URL: upstream.base,
      AI_MODEL: 'test-model',
      AI_API_KEY: 'test-key',
    })

    try {
      const session = await createSpace(server.base)
      const response = await postJson(
        server.base,
        '/api/ai/compile',
        { spaceId: session.spaceId, prompt: '做一个大时钟' },
        session.token,
      )
      expect(response.status).toBe(200)

      const payload = (await response.json()) as { doc: { version: string }; cached: boolean }
      expect(payload.doc.version).toBe('2.0')
      expect(payload.cached).toBe(false)

      expect(upstream.calls).toHaveLength(1)
      expect(upstream.calls[0]?.authorization).toBe('Bearer test-key')
      expect(upstream.calls[0]?.body.model).toBe('test-model')
      expect(Array.isArray(upstream.calls[0]?.body.messages)).toBe(true)

      const cached = await postJson(
        server.base,
        '/api/ai/compile',
        { spaceId: session.spaceId, prompt: '做一个大时钟' },
        session.token,
      )
      expect(((await cached.json()) as { cached: boolean }).cached).toBe(true)
      expect(upstream.calls).toHaveLength(1)
    } finally {
      await upstream.close()
    }
  })
})
