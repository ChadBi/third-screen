import { classifyIntent } from '../src/ai/intent'
import { parseCompiledSpec } from '../src/ai/parse'
import { buildCompileMessages, buildRepairMessages } from '../src/ai/prompt'
import { AI_WHITELIST_VERSION } from '../src/ai/types'
import type { AiSpecResult } from '../src/ai/validate'
import { safeParseAiSpec } from '../src/ai/validate'
import type { ScreenSpec } from '../src/core/model'
import { requestCompletion } from './ai'
import { randomHex } from './crypto'
import type { Env } from './env'
import { empty, json, readJson } from './http'
import { Registry } from './registry'
import { Room } from './room'
import { handleWeather } from './weather'

export { Registry, Room }

const VERSION = '1.1.0'
const SPACE_ID_PATTERN = /^[a-z0-9]{8,32}$/
const ROOM_ROUTE = /^\/api\/rooms\/([a-z0-9]{8,32})\/(ws|snapshot|code)$/

function roomStub(env: Env, spaceId: string): DurableObjectStub {
  return env.ROOM.get(env.ROOM.idFromName(spaceId))
}

function registryStub(env: Env): DurableObjectStub {
  return env.REGISTRY.get(env.REGISTRY.idFromName('global'))
}

function tokenFrom(request: Request, url: URL): string {
  const header = request.headers.get('Authorization') ?? ''
  if (header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim()
  }
  return url.searchParams.get('token') ?? ''
}

async function verifyToken(env: Env, spaceId: string, token: string): Promise<boolean> {
  if (!token) return false

  const response = await roomStub(env, spaceId).fetch(
    `https://room.internal/verify?token=${encodeURIComponent(token)}`,
  )
  return response.status === 204
}

async function issueCode(env: Env, spaceId: string, token: string): Promise<Response> {
  return registryStub(env).fetch('https://registry.internal/issue', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ spaceId, token }),
  })
}

async function createSpace(request: Request, env: Env): Promise<Response> {
  const payload = await readJson<{ name?: string }>(request)
  const name = (payload?.name?.trim() || '共享空间').slice(0, 24)
  const spaceId = randomHex(8)
  const token = randomHex(32)

  const init = await roomStub(env, spaceId).fetch('https://room.internal/init', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ spaceId, name, token }),
  })

  if (!init.ok) {
    return json({ error: 'room_init_failed' }, 500)
  }

  const codeResponse = await issueCode(env, spaceId, token)
  if (!codeResponse.ok) {
    return json({ error: 'code_issue_failed' }, 503)
  }

  const codePayload = (await codeResponse.json()) as { code: string; expiresAt: number }
  return json({ spaceId, token, ...codePayload }, 201)
}

async function joinSpace(request: Request, env: Env): Promise<Response> {
  const payload = await readJson<{ code?: string }>(request)
  const code = payload?.code?.trim() ?? ''

  if (!/^\d{6}$/.test(code)) {
    return json({ error: 'pairing_code_invalid' }, 404)
  }

  const response = await registryStub(env).fetch('https://registry.internal/resolve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  })

  if (!response.ok) {
    return json({ error: 'pairing_code_invalid' }, 404)
  }

  return json(await response.json())
}

function hashKey(input: string): string {
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function aiError(code: 'timeout' | 'not_configured' | 'upstream'): Response {
  if (code === 'timeout') return json({ error: 'ai_timeout' }, 504)
  if (code === 'not_configured') return json({ error: 'ai_unconfigured' }, 503)
  return json({ error: 'ai_upstream' }, 502)
}

function callRoomAi(
  env: Env,
  spaceId: string,
  token: string,
  path: string,
  body: unknown,
): Promise<Response> {
  return roomStub(env, spaceId).fetch(
    `https://room.internal${path}?token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  )
}

async function handleAiCompile(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const token = tokenFrom(request, url)
  const payload = await readJson<{
    spaceId?: string
    prompt?: string
    currentSpec?: unknown
  }>(request)

  const spaceId = payload?.spaceId?.trim() ?? ''
  const prompt = payload?.prompt?.trim() ?? ''

  if (!SPACE_ID_PATTERN.test(spaceId)) return json({ error: 'invalid_space' }, 400)
  if (!prompt || prompt.length > 200) return json({ error: 'invalid_prompt' }, 400)
  if (!(await verifyToken(env, spaceId, token))) return json({ error: 'unauthorized' }, 401)

  const intent = classifyIntent(prompt)
  if (intent === 'action') {
    return json({
      intent,
      spec: null,
      cached: false,
      message: '这是一条状态或动作，不生成新屏',
    })
  }

  let currentSpec: ScreenSpec | undefined
  if (intent === 'modify' && payload?.currentSpec) {
    const parsed = safeParseAiSpec(payload.currentSpec)
    if (parsed.ok) currentSpec = parsed.spec
  }

  const normalized = prompt.replace(/\s+/g, ' ')
  const key = [
    spaceId,
    AI_WHITELIST_VERSION,
    hashKey(normalized),
    intent === 'modify' ? hashKey(JSON.stringify(currentSpec ?? null)) : '',
  ]
    .filter(Boolean)
    .join(':')

  const prepare = await callRoomAi(env, spaceId, token, '/ai/prepare', { key })
  if (prepare.status === 429) return json({ error: 'rate_limited' }, 429)
  if (!prepare.ok) return json({ error: 'ai_unavailable' }, 503)

  const prepared = (await prepare.json()) as {
    status?: 'ok' | 'cached'
    spec?: unknown
    remaining?: number
  }

  if (prepared.status === 'cached') {
    const cached = safeParseAiSpec(prepared.spec)
    if (cached.ok) {
      return json({
        intent,
        spec: cached.spec,
        title: cached.spec.meta.title,
        cached: true,
        remaining: prepared.remaining,
      })
    }
  }

  const result = await requestCompletion(
    env,
    buildCompileMessages(prompt, { currentSpec }),
    prompt,
  )
  if (!result.ok) return aiError(result.error)

  const parsed = parseCompiledSpec(result.raw)
  let validated: AiSpecResult = parsed.ok
    ? safeParseAiSpec(parsed.value)
    : { ok: false, error: parsed.error }

  if (!validated.ok) {
    const repair = await requestCompletion(
      env,
      buildRepairMessages(prompt, result.raw, validated.error, { currentSpec }),
      prompt,
    )
    if (!repair.ok) return aiError(repair.error)

    const reparsed = parseCompiledSpec(repair.raw)
    validated = reparsed.ok
      ? safeParseAiSpec(reparsed.value)
      : { ok: false, error: reparsed.error }
  }

  if (!validated.ok) {
    return json({ error: 'invalid_spec', message: validated.error }, 422)
  }

  const written = await callRoomAi(env, spaceId, token, '/ai/complete', {
    key,
    spec: validated.spec,
  })
  if (!written.ok) return json({ error: 'ai_cache_failed' }, 503)

  return json({
    intent,
    spec: validated.spec,
    title: validated.spec.meta.title,
    cached: false,
    remaining: prepared.remaining,
  })
}

async function handleRoomRoute(
  request: Request,
  env: Env,
  spaceId: string,
  action: string,
): Promise<Response> {
  const url = new URL(request.url)
  const token = tokenFrom(request, url)

  if (action === 'ws') {
    const target = new URL(request.url)
    target.pathname = '/ws'
    return roomStub(env, spaceId).fetch(new Request(target.toString(), request))
  }

  if (action === 'snapshot') {
    const target = new URL(request.url)
    target.pathname = '/snapshot'
    return roomStub(env, spaceId).fetch(new Request(target.toString(), request))
  }

  if (request.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405)
  }

  if (!(await verifyToken(env, spaceId, token))) {
    return json({ error: 'unauthorized' }, 401)
  }

  const codeResponse = await issueCode(env, spaceId, token)
  if (!codeResponse.ok) {
    return json({ error: 'code_issue_failed' }, 503)
  }

  return json(await codeResponse.json())
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(request, env)
    } catch (error) {
      // 结构化日志：Cloudflare 控制台可按 level/scope 过滤。
      console.error(
        JSON.stringify({
          level: 'error',
          scope: 'worker',
          method: request.method,
          path: new URL(request.url).pathname,
          message: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        }),
      )
      return json({ error: 'internal_error' }, 500)
    }
  },
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)

  if (request.method === 'OPTIONS') {
    return empty(204)
  }

  if (url.pathname === '/health') {
    return json({ status: 'ok', version: VERSION, time: new Date().toISOString() })
  }

  if (url.pathname === '/api/spaces' && request.method === 'POST') {
    return createSpace(request, env)
  }

  if (url.pathname === '/api/spaces/join' && request.method === 'POST') {
    return joinSpace(request, env)
  }

  if (url.pathname === '/api/ai/compile' && request.method === 'POST') {
    try {
      return await handleAiCompile(request, env)
    } catch {
      return json({ error: 'internal_error' }, 500)
    }
  }

  if (url.pathname === '/api/v2/weather' && request.method === 'GET') {
    return handleWeather(request)
  }

  const match = ROOM_ROUTE.exec(url.pathname)
  if (match && SPACE_ID_PATTERN.test(match[1])) {
    try {
      return await handleRoomRoute(request, env, match[1], match[2])
    } catch {
      return json({ error: 'internal_error' }, 500)
    }
  }

  return json({ error: 'not_found' }, 404)
}
