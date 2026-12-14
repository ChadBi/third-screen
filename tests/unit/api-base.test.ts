import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  describeSessionSwitch,
  normalizeApiBase,
  probeMessage,
  readHealthPayload,
} from '../../src/core/api-base'
import {
  buildTimeApiBase,
  getApiBaseUrl,
  probeApiBase,
  readApiBaseOverride,
  resolveApiBase,
  writeApiBaseOverride,
} from '../../src/transport/api-base'
import type { KeyValueStore } from '../../src/transport/api-base'

class MemoryStore implements KeyValueStore {
  private rows = new Map<string, string>()

  getItem(key: string): string | null {
    return this.rows.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.rows.set(key, value)
  }

  removeItem(key: string): void {
    this.rows.delete(key)
  }

  get size(): number {
    return this.rows.size
  }
}

function healthResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('服务器地址校验', () => {
  it('接受 HTTPS 并去掉末尾斜杠', () => {
    expect(normalizeApiBase('https://third-screen.example.workers.dev/')).toEqual({
      ok: true,
      base: 'https://third-screen.example.workers.dev',
    })
    expect(normalizeApiBase('  https://api.example.com  ')).toEqual({
      ok: true,
      base: 'https://api.example.com',
    })
    expect(normalizeApiBase('https://api.example.com:8443')).toEqual({
      ok: true,
      base: 'https://api.example.com:8443',
    })
  })

  it('本机回环允许 HTTP，其余只接受 HTTPS', () => {
    expect(normalizeApiBase('http://localhost:8787/y')).toMatchObject({ ok: false })
    expect(normalizeApiBase('http://localhost:8787')).toEqual({
      ok: true,
      base: 'http://localhost:8787',
    })
    expect(normalizeApiBase('http://127.0.0.1:8787')).toMatchObject({ ok: true })
    expect(normalizeApiBase('http://api.example.com')).toMatchObject({
      ok: false,
      issue: 'not_https',
    })
    expect(normalizeApiBase('ftp://api.example.com')).toMatchObject({
      ok: false,
      issue: 'not_https',
    })
  })

  it('拒绝路径、参数、凭据与非法输入', () => {
    expect(normalizeApiBase('https://api.example.com/base')).toMatchObject({
      ok: false,
      issue: 'has_path',
    })
    expect(normalizeApiBase('https://api.example.com?x=1')).toMatchObject({
      ok: false,
      issue: 'has_path',
    })
    expect(normalizeApiBase('https://api.example.com#top')).toMatchObject({
      ok: false,
      issue: 'has_path',
    })
    expect(normalizeApiBase('https://user:pass@api.example.com')).toMatchObject({
      ok: false,
      issue: 'has_credentials',
    })
    expect(normalizeApiBase('not a url')).toMatchObject({ ok: false, issue: 'invalid_url' })
    expect(normalizeApiBase('   ')).toMatchObject({ ok: false, issue: 'empty' })
    expect(normalizeApiBase(`https://${'a'.repeat(220)}.com`)).toMatchObject({
      ok: false,
      issue: 'too_long',
    })
  })
})

describe('/health 探测', () => {
  it('成功时返回版本与耗时', async () => {
    const probe = await probeApiBase('https://api.example.com', {
      fetchImpl: async (input) => {
        expect(input).toBe('https://api.example.com/health')
        return healthResponse({ status: 'ok', version: '2.1.0', time: '2026-12-15T00:00:00Z' })
      },
    })

    expect(probe).toMatchObject({ kind: 'ok', version: '2.1.0' })
    if (probe.kind === 'ok') expect(probeMessage(probe)).toContain('2.1.0')
  })

  it('HTTP 错误、非 JSON 与不健康都算失败', async () => {
    expect(
      await probeApiBase('https://api.example.com', {
        fetchImpl: async () => healthResponse({ error: 'not_found' }, 404),
      }),
    ).toEqual({ kind: 'http', status: 404 })

    expect(
      await probeApiBase('https://api.example.com', {
        fetchImpl: async () => new Response('<html>hello</html>', { status: 200 }),
      }),
    ).toEqual({ kind: 'invalid_response' })

    expect(
      await probeApiBase('https://api.example.com', {
        fetchImpl: async () => healthResponse({ status: 'degraded', version: '2.1.0' }),
      }),
    ).toEqual({ kind: 'unhealthy', status: 'degraded', version: '2.1.0' })
  })

  it('网络失败与超时可区分', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('network down')
    })
    expect(await probeApiBase('https://api.example.com')).toEqual({ kind: 'unreachable' })

    const hanging = (_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    expect(
      await probeApiBase('https://api.example.com', { fetchImpl: hanging, timeoutMs: 5 }),
    ).toEqual({ kind: 'timeout' })
  })

  it('/health 缺版本视为内容不合法', () => {
    expect(readHealthPayload({ status: 'ok' })).toBeNull()
    expect(readHealthPayload('ok')).toBeNull()
    expect(readHealthPayload({ status: 'ok', version: '2.1.0' })).toEqual({
      status: 'ok',
      version: '2.1.0',
    })
  })
})

describe('地址持久化与默认回退', () => {
  it('保存、读取与恢复默认', () => {
    const store = new MemoryStore()

    writeApiBaseOverride('https://self.example.com', store)
    expect(readApiBaseOverride(store)).toBe('https://self.example.com')

    writeApiBaseOverride(null, store)
    expect(readApiBaseOverride(store)).toBeNull()
    expect(store.size).toBe(0)
  })

  it('坏值不生效且会自愈清掉', () => {
    const store = new MemoryStore()
    store.setItem('third-screen:api-base:v1', 'http://insecure.example.com')

    expect(readApiBaseOverride(store)).toBeNull()
    expect(store.size).toBe(0)
  })

  it('优先本机设置，其次打包地址，最后 App 兜底', () => {
    expect(resolveApiBase('https://self.example.com', 'https://build.example.com', 'https://native.example.com')).toBe(
      'https://self.example.com',
    )
    expect(resolveApiBase(null, 'https://build.example.com', 'https://native.example.com')).toBe(
      'https://build.example.com',
    )
    expect(resolveApiBase(null, '', 'https://native.example.com')).toBe('https://native.example.com')
    expect(resolveApiBase(null, '', '')).toBe('')
  })

  it('Web 与 App 共用同一份本机设置', () => {
    const store = new MemoryStore()
    vi.stubGlobal('localStorage', store)

    writeApiBaseOverride('https://self.example.com')
    expect(getApiBaseUrl()).toBe('https://self.example.com')

    writeApiBaseOverride(null)
    expect(getApiBaseUrl()).toBe(buildTimeApiBase())
  })
})

describe('切换地址后的令牌校验', () => {
  it('令牌失效或空间不存在时提示重新加入', () => {
    const invalid = describeSessionSwitch('invalid')
    expect(invalid.rejoin).toBe(true)
    expect(invalid.message).toContain('重新加入')

    const missing = describeSessionSwitch('missing')
    expect(missing.rejoin).toBe(true)
    expect(missing.message).toContain('重新')
  })

  it('连通、离线与服务器错误不误报重新加入', () => {
    expect(describeSessionSwitch('ok')).toEqual({
      rejoin: false,
      message: '服务器地址已切换，已重新连接',
    })
    expect(describeSessionSwitch('offline').rejoin).toBe(false)
    expect(describeSessionSwitch('offline').message).toContain('检查地址')
    expect(describeSessionSwitch('server').rejoin).toBe(false)
  })
})
