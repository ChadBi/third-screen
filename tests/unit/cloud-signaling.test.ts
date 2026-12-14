import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CloudTransport } from '../../src/transport/cloud'
import type { ServerFrame } from '../../src/core/protocol'

// 最小 WebSocket mock，可触发 onopen / onmessage 并记录发送内容。
class MockWebSocket {
  static instances: MockWebSocket[] = []
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []
  constructor() {
    MockWebSocket.instances.push(this)
  }
  send(data: string): void {
    this.sent.push(data)
  }
  close(): void {}
  triggerOpen(): void {
    this.onopen?.()
  }
  triggerMessage(data: string): void {
    this.onmessage?.({ data })
  }
}

const originalWebSocket = globalThis.WebSocket

beforeEach(() => {
  MockWebSocket.instances = []
  globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket
})

afterEach(() => {
  globalThis.WebSocket = originalWebSocket
})

function connect(): CloudTransport {
  const transport = new CloudTransport({ token: 'token', baseUrl: 'http://localhost' })
  void transport.connect('room-1')
  const ws = MockWebSocket.instances[0]
  ws.triggerOpen()
  return transport
}

describe('CloudTransport 信令钩子', () => {
  it('收到 signal 帧时调用 onSignal', () => {
    const transport = connect()
    let received: ServerFrame | null = null
    ;(transport as unknown as { onSignal: (f: ServerFrame) => void }).onSignal = (f) => {
      received = f
    }
    MockWebSocket.instances[0].triggerMessage(
      JSON.stringify({ kind: 'signal', from: 'peer-a', data: { sdp: 'v=0' } }),
    )
    expect(received).toEqual({ kind: 'signal', from: 'peer-a', data: { sdp: 'v=0' } })
  })

  it('收到 hello 帧时调用 onHello', () => {
    const transport = connect()
    let peer: string | null = null
    ;(transport as unknown as { onHello: (p: string) => void }).onHello = (p) => {
      peer = p
    }
    MockWebSocket.instances[0].triggerMessage(JSON.stringify({ kind: 'hello', peer: 'self-1' }))
    expect(peer).toBe('self-1')
  })

  it('收到 peers / peer-join / peer-leave 帧时调用 onPresence', () => {
    const transport = connect()
    const calls: ServerFrame[] = []
    ;(transport as unknown as { onPresence: (f: ServerFrame) => void }).onPresence = (f) => {
      calls.push(f)
    }
    const ws = MockWebSocket.instances[0]
    ws.triggerMessage(JSON.stringify({ kind: 'peers', peers: ['a'] }))
    ws.triggerMessage(JSON.stringify({ kind: 'peer-join', peer: 'b' }))
    ws.triggerMessage(JSON.stringify({ kind: 'peer-leave', peer: 'a' }))
    expect(calls).toEqual([
      { kind: 'peers', peers: ['a'] },
      { kind: 'peer-join', peer: 'b' },
      { kind: 'peer-leave', peer: 'a' },
    ])
  })

  it('sendSignal 向 socket 发送 signal 帧', () => {
    const transport = connect()
    ;(transport as unknown as { sendSignal: (to: string | undefined, data: unknown) => void }).sendSignal(
      'peer-b',
      { sdp: 'answer' },
    )
    const sent = JSON.parse(MockWebSocket.instances[0].sent.at(-1)!)
    expect(sent).toEqual({ kind: 'signal', to: 'peer-b', data: { sdp: 'answer' } })
  })

  it('sendSignal 不带 to 时表示广播', () => {
    const transport = connect()
    ;(transport as unknown as { sendSignal: (to: string | undefined, data: unknown) => void }).sendSignal(
      undefined,
      'ice',
    )
    const sent = JSON.parse(MockWebSocket.instances[0].sent.at(-1)!)
    expect(sent).toEqual({ kind: 'signal', data: 'ice' })
  })

  it('既有 event 行为不受影响', () => {
    const transport = connect()
    const events: unknown[] = []
    transport.subscribe((e) => events.push(e))
    MockWebSocket.instances[0].triggerMessage(
      JSON.stringify({ kind: 'event', event: { id: 'e1', type: 'note', payload: {}, at: 1 } }),
    )
    expect(events).toHaveLength(1)
  })
})
