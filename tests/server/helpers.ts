import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import WebSocket from 'ws'
import { startApp } from '../../server/app'
import type { App } from '../../server/app'
import { loadConfig } from '../../server/config'

export interface TestServer {
  app: App
  base: string
  wsBase: string
  dir: string
  close(): Promise<void>
}

/** 每个测试用独立临时目录与随机端口，真实走 HTTP/WS，不 mock 网络层。 */
export async function startTestServer(
  env: Record<string, string> = {},
  files: Record<string, string> = {},
): Promise<TestServer> {
  const dir = await mkdtemp(join(tmpdir(), 'third-screen-server-'))
  const publicDir = join(dir, 'public')

  for (const [name, content] of Object.entries(files)) {
    const target = join(publicDir, name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content)
  }
  await mkdir(publicDir, { recursive: true })

  const config = loadConfig({
    PORT: '0',
    HOST: '127.0.0.1',
    DATA_DIR: join(dir, 'data'),
    PUBLIC_DIR: publicDir,
    LOG_LEVEL: 'error',
    ENVIRONMENT: 'test',
    ...env,
  })

  const app = await startApp(config)
  const base = `http://127.0.0.1:${app.port}`

  return {
    app,
    base,
    wsBase: `ws://127.0.0.1:${app.port}`,
    dir,
    async close() {
      await app.close()
      await rm(dir, { recursive: true, force: true })
    },
  }
}

export async function postJson(
  base: string,
  path: string,
  body: unknown,
  token?: string,
): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

export interface SpaceSession {
  spaceId: string
  token: string
  code: string
  expiresAt: number
}

export async function createSpace(base: string, name = '测试空间'): Promise<SpaceSession> {
  const response = await postJson(base, '/api/spaces', { name })
  const payload = (await response.json()) as SpaceSession
  return payload
}

export class WsClient {
  readonly ws: WebSocket
  readonly frames: Array<Record<string, unknown>> = []
  private consumed = new Set<number>()
  private waiters: Array<{
    kind: string
    resolve: (frame: Record<string, unknown>) => void
    timer: ReturnType<typeof setTimeout>
  }> = []

  private constructor(ws: WebSocket) {
    this.ws = ws
    ws.on('message', (data) => {
      const frame = JSON.parse(data.toString()) as Record<string, unknown>
      this.frames.push(frame)
      const index = this.waiters.findIndex((waiter) => waiter.kind === frame.kind)
      if (index === -1) return
      const [waiter] = this.waiters.splice(index, 1)
      clearTimeout(waiter.timer)
      waiter.resolve(frame)
    })
  }

  static async connect(base: string, spaceId: string, token: string): Promise<WsClient> {
    const ws = new WebSocket(
      `${base.replace(/^http/, 'ws')}/api/rooms/${spaceId}/ws?token=${encodeURIComponent(token)}`,
    )
    // 先挂监听再等 open：服务端在握手后立刻推 hello/peers/snapshot，晚挂会漏帧。
    const client = new WsClient(ws)
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve())
      ws.once('error', reject)
    })
    return client
  }

  waitFor<T = Record<string, unknown>>(kind: string, timeoutMs = 4000): Promise<T> {
    const existing = this.frames.findIndex(
      (frame, index) => frame.kind === kind && !this.consumed.has(index),
    )
    if (existing !== -1) {
      this.consumed.add(existing)
      return Promise.resolve(this.frames[existing] as T)
    }

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((waiter) => waiter.timer !== timer)
        reject(
          new Error(`等待帧 ${kind} 超时；已收到：${this.frames.map((f) => f.kind).join(',')}`),
        )
      }, timeoutMs)

      this.waiters.push({
        kind,
        timer,
        resolve: (frame) => {
          const index = this.frames.lastIndexOf(frame)
          if (index !== -1) this.consumed.add(index)
          resolve(frame as T)
        },
      })
    })
  }

  send(frame: unknown): void {
    this.ws.send(JSON.stringify(frame))
  }

  close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve()
    return new Promise((resolve) => {
      this.ws.once('close', () => resolve())
      this.ws.close()
    })
  }
}

/** 握手阶段的鉴权失败只能在 upgrade 响应里看到状态码。 */
export function upgradeStatus(base: string, spaceId: string, token: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `${base.replace(/^http/, 'ws')}/api/rooms/${spaceId}/ws?token=${encodeURIComponent(token)}`,
    )
    ws.once('unexpected-response', (_request, response) => {
      resolve(response.statusCode ?? 0)
      ws.terminate()
    })
    ws.once('open', () => {
      ws.terminate()
      reject(new Error('握手意外成功'))
    })
    ws.once('error', (error) => {
      if (String(error.message).includes('Unexpected server response')) return
      reject(error)
    })
  })
}
