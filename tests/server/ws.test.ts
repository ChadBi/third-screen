import { afterEach, describe, expect, it } from 'vitest'
import { migrateScreenSpec } from '../../src/core/spec/migrate'
import type { ScreenDoc } from '../../src/core/spec/types'
import { createSpace, startTestServer, upgradeStatus, WsClient } from './helpers'
import type { TestServer } from './helpers'

let server: TestServer | null = null
const clients: WsClient[] = []

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close()
  await server?.close()
  server = null
})

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function messageEvent(id: string, text = '今晚吃什么') {
  return {
    id,
    type: 'message',
    authorId: 'm1',
    createdAt: Date.now(),
    priority: 'normal',
    visibility: 'space',
    payload: { text },
  }
}

async function connect(testServer: TestServer, spaceId: string, token: string): Promise<WsClient> {
  const client = await WsClient.connect(testServer.base, spaceId, token)
  clients.push(client)
  return client
}

describe('WebSocket 房间协议', () => {
  it('连接后依次收到 hello / peers / snapshot', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const client = await connect(server, session.spaceId, session.token)

    const hello = await client.waitFor<{ peer: string }>('hello')
    expect(hello.peer).toBeTruthy()

    const peers = await client.waitFor<{ peers: string[] }>('peers')
    expect(peers.peers).toEqual([])

    const snapshot = await client.waitFor<{ state: { space: { id: string } } }>('snapshot')
    expect(snapshot.state.space.id).toBe(session.spaceId)
  })

  it('新端加入会广播 peer-join，第二端 peers 含第一端', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)

    const first = await connect(server, session.spaceId, session.token)
    const firstHello = await first.waitFor<{ peer: string }>('hello')

    const second = await connect(server, session.spaceId, session.token)
    const secondHello = await second.waitFor<{ peer: string }>('hello')
    const secondPeers = await second.waitFor<{ peers: string[] }>('peers')
    expect(secondPeers.peers).toEqual([firstHello.peer])

    const join = await first.waitFor<{ peer: string }>('peer-join')
    expect(join.peer).toBe(secondHello.peer)
  })

  it('事件广播给所有端并落库，重连快照可补齐', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const first = await connect(server, session.spaceId, session.token)
    await first.waitFor('snapshot')
    const second = await connect(server, session.spaceId, session.token)
    await second.waitFor('snapshot')

    const event = messageEvent('evt-broadcast-1')
    first.send({ kind: 'event', event })

    for (const client of [first, second]) {
      const frame = await client.waitFor<{ event: { id: string } }>('event')
      expect(frame.event.id).toBe(event.id)
    }

    const third = await connect(server, session.spaceId, session.token)
    const snapshot = await third.waitFor<{ state: { events: Array<{ id: string }> } }>('snapshot')
    expect(snapshot.state.events[0]?.id).toBe(event.id)
  })

  it('重复事件按 id 幂等，不会重复落库', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const client = await connect(server, session.spaceId, session.token)
    await client.waitFor('snapshot')

    const event = messageEvent('evt-idempotent')
    client.send({ kind: 'event', event })
    await client.waitFor('event')
    client.send({ kind: 'event', event })
    await delay(250)

    expect(client.frames.filter((frame) => frame.kind === 'event')).toHaveLength(1)
  })

  it('private 事件与非法事件被拒绝', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const client = await connect(server, session.spaceId, session.token)
    await client.waitFor('snapshot')

    client.send({ kind: 'event', event: { ...messageEvent('evt-private'), visibility: 'private' } })
    const privateError = await client.waitFor<{ message: string }>('error')
    expect(privateError.message).toContain('private')

    client.send({ kind: 'event', event: { type: 'message' } })
    const invalidError = await client.waitFor<{ message: string }>('error')
    expect(invalidError.message).toContain('事件内容不合法')
  })

  it('ping 返回 pong 并回显 at', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const client = await connect(server, session.spaceId, session.token)
    await client.waitFor('snapshot')

    client.send({ kind: 'ping', at: 1700000000000 })
    const pong = await client.waitFor<{ at: number }>('pong')
    expect(pong.at).toBe(1700000000000)
  })

  it('ops 广播并合并进快照，重放不重复生效', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const first = await connect(server, session.spaceId, session.token)
    const snapshot = await first.waitFor<{ state: { spec: unknown } }>('snapshot')
    const second = await connect(server, session.spaceId, session.token)
    await second.waitFor('snapshot')

    const doc: ScreenDoc = migrateScreenSpec(
      snapshot.state.spec as Parameters<typeof migrateScreenSpec>[0],
    )
    const op = {
      id: 'op-doc-1',
      domain: 'doc' as const,
      entityId: 'screen',
      fields: { json: { l: 1, t: Date.now(), a: 'test', v: JSON.stringify(doc) } },
    }

    first.send({ kind: 'ops', ops: [op] })
    const frame = await second.waitFor<{ ops: Array<{ id: string }>; from: string }>('ops')
    expect(frame.ops[0]?.id).toBe(op.id)
    expect(frame.from).toBeTruthy()

    const resend = await connect(server, session.spaceId, session.token)
    const replay = await resend.waitFor<{
      state: { sync: { entities: Record<string, { id: string }> } }
    }>('snapshot')
    expect(replay.state.sync.entities['doc:screen']?.id).toBe('screen')

    first.send({ kind: 'ops', ops: [op] })
    await delay(250)
    expect(second.frames.filter((item) => item.kind === 'ops')).toHaveLength(1)
  })

  it('非法 doc op 不进入快照', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const client = await connect(server, session.spaceId, session.token)
    await client.waitFor('snapshot')

    client.send({
      kind: 'ops',
      ops: [
        {
          id: 'op-bad-doc',
          domain: 'doc',
          entityId: 'screen',
          fields: { json: { l: 1, t: Date.now(), a: 'test', v: '{"version":"2.0"}' } },
        },
      ],
    })

    const error = await client.waitFor<{ message: string }>('error')
    expect(error.message).toContain('屏幕文档不合法')
  })

  it('signal 按 to 定向转发，不落库', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const first = await connect(server, session.spaceId, session.token)
    const firstHello = await first.waitFor<{ peer: string }>('hello')
    const second = await connect(server, session.spaceId, session.token)
    const secondHello = await second.waitFor<{ peer: string }>('hello')
    const third = await connect(server, session.spaceId, session.token)
    await third.waitFor('snapshot')

    first.send({ kind: 'signal', to: secondHello.peer, data: { sdp: 'offer' } })
    const signal = await second.waitFor<{ from: string; data: unknown }>('signal')
    expect(signal.from).toBe(firstHello.peer)
    expect(signal.data).toEqual({ sdp: 'offer' })

    await delay(200)
    expect(third.frames.filter((frame) => frame.kind === 'signal')).toHaveLength(0)
  })

  it('断线期间的事件在重连快照里补齐', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const first = await connect(server, session.spaceId, session.token)
    await first.waitFor('snapshot')
    const second = await connect(server, session.spaceId, session.token)
    await second.waitFor('snapshot')
    await second.close()

    const event = messageEvent('evt-offline-1')
    first.send({ kind: 'event', event })
    await first.waitFor('event')

    const reconnected = await connect(server, session.spaceId, session.token)
    const snapshot = await reconnected.waitFor<{ state: { events: Array<{ id: string }> } }>(
      'snapshot',
    )
    expect(snapshot.state.events.map((item) => item.id)).toContain(event.id)
  })

  it('断开的端会收到 peer-leave', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)
    const first = await connect(server, session.spaceId, session.token)
    await first.waitFor('snapshot')
    const second = await connect(server, session.spaceId, session.token)
    const secondHello = await second.waitFor<{ peer: string }>('hello')
    await first.waitFor('peer-join')

    await second.close()
    const leave = await first.waitFor<{ peer: string }>('peer-leave')
    expect(leave.peer).toBe(secondHello.peer)
  })

  it('错误令牌与未知空间在握手阶段被拒绝', async () => {
    server = await startTestServer()
    const session = await createSpace(server.base)

    expect(await upgradeStatus(server.base, session.spaceId, 'f'.repeat(64))).toBe(401)
    expect(await upgradeStatus(server.base, 'z'.repeat(16), session.token)).toBe(404)
  })
})
