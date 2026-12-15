import { classifyIntent } from '../../src/ai/intent'
import { compileDslText, patchDslText } from '../../src/ai/compiler'
import { mockCompileRaw, mockPatchRaw } from '../../src/ai/mock'
import {
  AI_CATALOG_HASH,
  buildCompileMessages,
  buildPatchMessages,
  buildPatchRepairMessages,
  buildRepairMessages,
} from '../../src/ai/prompt'
import { AI_WHITELIST_VERSION } from '../../src/ai/types'
import type { ScreenDoc } from '../../src/core/spec/types'
import type { ValidationIssue } from '../../src/core/spec/validate'
import { formatIssues, validateDoc } from '../../src/core/spec/validate'
import { requestCompletion } from './ai'
import { randomHex } from './crypto'
import type { Env } from './env'
import { empty, json, readJson } from './http'
import { Registry } from './registry'
import { Room } from './room'
import { handleWeather } from './weather'

export { Registry, Room }

const VERSION = '2.1.1'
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

function invalidDoc(issues: ValidationIssue[]): Response {
  return json(
    {
      error: 'invalid_doc',
      message: `模型返回的屏不合法：${formatIssues(issues)}`,
      issues,
    },
    422,
  )
}

async function handleAiCompile(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const token = tokenFrom(request, url)
  const payload = await readJson<{
    spaceId?: string
    prompt?: string
    currentDoc?: unknown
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
      doc: null,
      cached: false,
      message: '这是一条状态或动作，不生成新屏',
    })
  }

  let currentDoc: ScreenDoc | undefined
  if (intent === 'modify') {
    if (!payload?.currentDoc) {
      return json({ error: 'invalid_doc', message: '修改屏幕需要先有一份当前文档' }, 400)
    }
    const checked = validateDoc(payload.currentDoc, { origin: 'manual' })
    if (!checked.ok) {
      return json(
        {
          error: 'invalid_doc',
          message: `当前屏幕文档不合法：${formatIssues(checked.issues)}`,
          issues: checked.issues,
        },
        400,
      )
    }
    currentDoc = checked.doc
  }

  const normalized = prompt.replace(/\s+/g, ' ')
  const key = [
    spaceId,
    AI_WHITELIST_VERSION,
    AI_CATALOG_HASH,
    hashKey(normalized),
    intent === 'modify' ? hashKey(JSON.stringify(currentDoc ?? null)) : '',
  ]
    .filter(Boolean)
    .join(':')

  const prepare = await callRoomAi(env, spaceId, token, '/ai/prepare', { key })
  if (prepare.status === 429) return json({ error: 'rate_limited' }, 429)
  if (!prepare.ok) return json({ error: 'ai_unavailable' }, 503)

  const prepared = (await prepare.json()) as {
    status?: 'ok' | 'cached'
    doc?: unknown
    remaining?: number
  }

  if (prepared.status === 'cached') {
    const cached = validateDoc(prepared.doc, { origin: 'ai' })
    if (cached.ok) {
      return json({
        intent,
        doc: cached.doc,
        title: cached.doc.title,
        cached: true,
        remaining: prepared.remaining,
      })
    }
  }

  let doc: ScreenDoc

  if (intent === 'modify' && currentDoc) {
    const first = await requestCompletion(
      env,
      buildPatchMessages(prompt, currentDoc),
      mockPatchRaw(prompt, currentDoc),
    )
    if (!first.ok) return aiError(first.error)

    let patched = patchDslText(currentDoc, first.raw)
    if (!patched.ok) {
      const repair = await requestCompletion(
        env,
        buildPatchRepairMessages(prompt, currentDoc, first.raw, formatIssues(patched.issues)),
        mockPatchRaw(prompt, currentDoc),
      )
      if (!repair.ok) return aiError(repair.error)
      patched = patchDslText(currentDoc, repair.raw)
    }

    if (!patched.ok) return invalidDoc(patched.issues)
    doc = patched.doc
  } else {
    const first = await requestCompletion(
      env,
      buildCompileMessages(prompt),
      mockCompileRaw(prompt),
    )
    if (!first.ok) return aiError(first.error)

    let compiled = compileDslText(first.raw, {
      origin: 'ai',
      id: `scr_ai_${hashKey(`${spaceId}:${normalized}`)}`,
    })
    if (!compiled.ok) {
      const repair = await requestCompletion(
        env,
        buildRepairMessages(prompt, first.raw, formatIssues(compiled.issues)),
        mockCompileRaw(prompt),
      )
      if (!repair.ok) return aiError(repair.error)
      compiled = compileDslText(repair.raw, {
        origin: 'ai',
        id: `scr_ai_${hashKey(`${spaceId}:${normalized}`)}`,
      })
    }

    if (!compiled.ok) return invalidDoc(compiled.issues)
    doc = compiled.doc
  }

  const written = await callRoomAi(env, spaceId, token, '/ai/complete', { key, doc })
  if (!written.ok) return json({ error: 'ai_cache_failed' }, 503)

  return json({
    intent,
    doc,
    title: doc.title,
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
