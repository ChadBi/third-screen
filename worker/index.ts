import { randomHex } from './crypto'
import { empty, json, readJson } from './http'
import { Registry } from './registry'
import { Room } from './room'

export { Registry, Room }

interface Env {
  ROOM: DurableObjectNamespace
  REGISTRY: DurableObjectNamespace
}

const VERSION = '0.3.0'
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

    const match = ROOM_ROUTE.exec(url.pathname)
    if (match && SPACE_ID_PATTERN.test(match[1])) {
      try {
        return await handleRoomRoute(request, env, match[1], match[2])
      } catch {
        return json({ error: 'internal_error' }, 500)
      }
    }

    return json({ error: 'not_found' }, 404)
  },
}
