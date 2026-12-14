import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { P2PTransport } from '../../src/transport/p2p'
import type { SignalingAdapter } from '../../src/transport/p2p'
import type { SpaceEvent } from '../../src/core/model'
import type { TransportStatus } from '../../src/transport/types'

class MockDataChannel {
  readyState: 'connecting' | 'open' | 'closing' | 'closed' = 'connecting'
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  sent: string[] = []
  binary: ArrayBuffer[] = []
  bufferedAmount = 0
  binaryType = 'blob'
  label: string
  constructor(label: string) {
    this.label = label
  }
  send(data: string | ArrayBuffer): void {
    if (typeof data === 'string') this.sent.push(data)
    else this.binary.push(data)
  }
  close(): void {
    this.readyState = 'closed'
  }
  triggerOpen(): void {
    this.readyState = 'open'
    this.onopen?.()
  }
  triggerMessage(data: unknown): void {
    this.onmessage?.({ data })
  }
  triggerClose(): void {
    this.readyState = 'closed'
    this.onclose?.()
  }
}

class MockPeerConnection {
  static instances: MockPeerConnection[] = []
  localDescription: unknown = null
  remoteDescription: unknown = null
  onicecandidate: ((e: { candidate: unknown }) => void) | null = null
  ondatachannel: ((e: { channel: MockDataChannel }) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  dataChannels: MockDataChannel[] = []
  createdOffer = false
  createdAnswer = false
  remoteSet = false
  closed = false
  constructor() {
    MockPeerConnection.instances.push(this)
  }
  createDataChannel(label: string): MockDataChannel {
    const dc = new MockDataChannel(label)
    this.dataChannels.push(dc)
    return dc
  }
  async createOffer(): Promise<{ type: string; sdp: string }> {
    this.createdOffer = true
    return { type: 'offer', sdp: 'offer-sdp' }
  }
  async createAnswer(): Promise<{ type: string; sdp: string }> {
    this.createdAnswer = true
    return { type: 'answer', sdp: 'answer-sdp' }
  }
  async setLocalDescription(d: unknown): Promise<void> {
    this.localDescription = d
  }
  async setRemoteDescription(d: unknown): Promise<void> {
    this.remoteDescription = d
    this.remoteSet = true
  }
  async addIceCandidate(_c: unknown): Promise<void> {}
  close(): void {
    this.closed = true
  }
}

const sharedEvent: SpaceEvent = {
  id: 'e1',
  authorId: 'm1',
  createdAt: 1_700_000_000_000,
  priority: 'normal',
  visibility: 'space',
  type: 'message',
  payload: { text: 'hi' },
} as SpaceEvent

const privateEvent: SpaceEvent = {
  ...sharedEvent,
  id: 'e-private',
  visibility: 'private',
} as SpaceEvent

const originalPC = globalThis.RTCPeerConnection

beforeEach(() => {
  MockPeerConnection.instances = []
  globalThis.RTCPeerConnection = MockPeerConnection as unknown as typeof RTCPeerConnection
})

afterEach(() => {
  globalThis.RTCPeerConnection = originalPC
})

function makeTransport(myPeerId: string): {
  transport: P2PTransport
  signaling: SignalingAdapter & { sent: Array<{ to?: string; data: unknown }> }
  readyFlag: { value: boolean }
} {
  const readyFlag = { value: false }
  const signaling: SignalingAdapter & { sent: Array<{ to?: string; data: unknown }> } = {
    sent: [],
    sendSignal(to, data) {
      this.sent.push({ to, data })
    },
  }
  const transport = new P2PTransport({
    myPeerId,
    signaling,
    onReady: () => {
      readyFlag.value = true
    },
  })
  return { transport, signaling, readyFlag }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function lastPeerId(signaling: SignalingAdapter & { sent: Array<{ to?: string; data: unknown }> }): string {
  return signaling.sent.at(-1)?.to as string
}

describe('P2PTransport glare tie-break', () => {
  it('myPeerId 较小时对新 peer 主动发起 offer 并创建 DataChannel', async () => {
    const { transport, signaling } = makeTransport('aaa')
    await transport.connect('r1')

    signaling.onPresence?.({ kind: 'peers', peers: ['bbb'] })
    await flush()

    expect(MockPeerConnection.instances).toHaveLength(1)
    const pc = MockPeerConnection.instances[0]
    expect(pc.createdOffer).toBe(true)
    expect(pc.dataChannels).toHaveLength(1)
    expect(lastPeerId(signaling)).toBe('bbb')
  })

  it('myPeerId 较大时不主动 offer，收到对端 offer 才 createAnswer', async () => {
    const { transport, signaling } = makeTransport('zzz')
    await transport.connect('r1')

    signaling.onPresence?.({ kind: 'peers', peers: ['aaa'] })
    await flush()
    expect(MockPeerConnection.instances).toHaveLength(0)

    signaling.onSignal?.('aaa', { type: 'offer', sdp: 'offer-from-aaa' })
    await flush()

    expect(MockPeerConnection.instances).toHaveLength(1)
    const pc = MockPeerConnection.instances[0]
    expect(pc.createdAnswer).toBe(true)
    expect(pc.remoteSet).toBe(true)
    expect(lastPeerId(signaling)).toBe('aaa')
  })
})

describe('P2PTransport 状态与广播', () => {
  it('DataChannel open 后 onReady 触发且 status 为 online', async () => {
    const { transport, signaling, readyFlag } = makeTransport('aaa')
    let status: TransportStatus = 'offline'
    transport.subscribeStatus((s) => {
      status = s
    })
    await transport.connect('r1')

    signaling.onPresence?.({ kind: 'peers', peers: ['bbb'] })
    await flush()
    const dc = MockPeerConnection.instances[0].dataChannels[0]
    dc.triggerOpen()
    await flush()

    expect(readyFlag.value).toBe(true)
    expect(status).toBe('online')
  })

  it('send 只发到 open 的 channel，且 private 事件被丢弃', async () => {
    const { transport, signaling } = makeTransport('aaa')
    await transport.connect('r1')
    signaling.onPresence?.({ kind: 'peers', peers: ['bbb'] })
    await flush()
    const dc = MockPeerConnection.instances[0].dataChannels[0]

    // channel 未 open 前发送，不应投递
    transport.send(sharedEvent)
    expect(dc.sent).toHaveLength(0)

    dc.triggerOpen()
    transport.send(sharedEvent)
    transport.send(privateEvent)
    await flush()

    const decoded = dc.sent.map((s) => JSON.parse(s))
    expect(decoded).toEqual([expect.objectContaining({ id: 'e1' })])
    expect(decoded.some((e) => e.visibility === 'private')).toBe(false)
  })

  it('收到对端事件时转发给订阅者（非 ping/pong）', async () => {
    const { transport, signaling } = makeTransport('aaa')
    const received: SpaceEvent[] = []
    transport.subscribe((e) => received.push(e))
    await transport.connect('r1')

    signaling.onPresence?.({ kind: 'peers', peers: ['bbb'] })
    await flush()
    // offerer 侧通道由 createDataChannel 创建，模拟对端消息到达
    const dc = MockPeerConnection.instances[0].dataChannels[0]
    dc.triggerOpen()
    await flush()

    dc.triggerMessage(JSON.stringify(sharedEvent))
    await flush()
    expect(received).toEqual([expect.objectContaining({ id: 'e1' })])
  })
})

describe('P2PTransport 照片直连', () => {
  it('channel open 前没有照片通道，open 后二进制与照片控制帧走照片订阅者', async () => {
    const { transport, signaling } = makeTransport('aaa')
    await transport.connect('r1')
    signaling.onPresence?.({ kind: 'peers', peers: ['bbb'] })
    await flush()
    const dc = MockPeerConnection.instances[0].dataChannels[0]

    expect(transport.photoLink()).toBe('none')
    expect(transport.sendPhoto(new ArrayBuffer(4))).toBe(-1)

    dc.triggerOpen()
    expect(transport.photoLink()).toBe('p2p')
    // 二进制通道，避免默认 blob 多一次转换。
    expect(dc.binaryType).toBe('arraybuffer')

    const photos: Array<string | ArrayBuffer> = []
    const events: SpaceEvent[] = []
    transport.subscribePhoto((frame) => photos.push(frame))
    transport.subscribe((event) => events.push(event))

    const packet = new ArrayBuffer(8)
    expect(transport.sendPhoto(packet)).toBe(0)
    expect(dc.binary).toContain(packet)

    dc.triggerMessage(packet)
    dc.triggerMessage(JSON.stringify({ kind: 'photo-ack', id: 'photo_1' }))
    dc.triggerMessage(JSON.stringify(sharedEvent))
    await flush()

    expect(photos).toHaveLength(2)
    expect(events).toEqual([expect.objectContaining({ id: 'e1' })])
  })
})

describe('P2PTransport mesh 上限', () => {
  it('已与 4 个 peer 建连后，第 5 个 peer 不再发起 offer', async () => {
    const { transport, signaling } = makeTransport('aaa')
    await transport.connect('r1')

    const peers = ['bbb', 'ccc', 'ddd', 'eee']
    for (const p of peers) {
      signaling.onPresence?.({ kind: 'peer-join', peer: p })
      await flush()
      const pc = MockPeerConnection.instances.at(-1)
      expect(pc?.createdOffer).toBe(true)
      pc!.dataChannels[0].triggerOpen()
      await flush()
    }
    expect(MockPeerConnection.instances).toHaveLength(4)

    signaling.onPresence?.({ kind: 'peer-join', peer: 'fff' })
    await flush()
    expect(MockPeerConnection.instances).toHaveLength(4)
  })
})

describe('P2PTransport 心跳', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('channel open 后每 5s 发 ping，收到 pong 复位', async () => {
    const { transport, signaling } = makeTransport('aaa')
    await transport.connect('r1')
    signaling.onPresence?.({ kind: 'peers', peers: ['bbb'] })
    await flush()
    const dc = MockPeerConnection.instances[0].dataChannels[0]
    dc.triggerOpen()
    await flush()

    vi.advanceTimersByTime(5000)
    await flush()
    const firstPing = JSON.parse(dc.sent.at(-1)!)
    expect(firstPing.kind).toBe('ping')

    // 对端回 pong
    dc.triggerMessage(JSON.stringify({ kind: 'pong', at: firstPing.at }))
    vi.advanceTimersByTime(10000)
    await flush()
    // 连接仍存活：channel 未被关闭，仍能继续发 ping
    expect(dc.readyState).toBe('open')
    expect(MockPeerConnection.instances[0].closed).toBe(false)
  })
})
