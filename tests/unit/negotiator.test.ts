import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpaceEvent } from '../../src/core/model'

const hoisted = vi.hoisted(() => ({
  cloudInstances: [] as Array<Record<string, unknown>>,
  p2pInstances: [] as Array<Record<string, unknown>>,
}))

vi.mock('../../src/transport/cloud', () => ({
  CloudTransport: class MockCloud {
    onSignal: unknown = null
    onHello: unknown = null
    onPresence: unknown = null
    opts: unknown
    constructor(opts: unknown) {
      this.opts = opts
      hoisted.cloudInstances.push(this as unknown as Record<string, unknown>)
    }
    connect = vi.fn(async () => {})
    subscribe = vi.fn(() => () => {})
    subscribeOps = vi.fn(() => () => {})
    subscribeSnapshot = vi.fn(() => () => {})
    subscribeStatus = vi.fn(() => () => {})
    subscribePhoto = vi.fn(() => () => {})
    send = vi.fn()
    sendOps = vi.fn()
    sendSignal = vi.fn()
    sendPhoto = vi.fn(() => -1)
    photoLink = vi.fn(() => 'none')
    status = vi.fn(() => 'online')
    close = vi.fn()
  },
}))

vi.mock('../../src/transport/p2p', () => ({
  P2PTransport: class MockP2P {
    opts: { onReady?: () => void }
    constructor(opts: { onReady?: () => void }) {
      this.opts = opts
      hoisted.p2pInstances.push(this as unknown as Record<string, unknown>)
    }
    connect = vi.fn(async () => {})
    subscribe = vi.fn(() => () => {})
    subscribeOps = vi.fn(() => () => {})
    subscribeSnapshot = vi.fn(() => () => {})
    subscribeStatus = vi.fn(() => () => {})
    subscribePhoto = vi.fn(() => () => {})
    send = vi.fn()
    sendOps = vi.fn()
    sendPhoto = vi.fn(() => 0)
    photoLink = vi.fn(() => 'p2p')
    status = vi.fn(() => 'online')
    close = vi.fn()
  },
}))

import { NegotiatedTransport } from '../../src/transport/negotiator'

const e1 = { id: 'e1' } as unknown as SpaceEvent
const e2 = { id: 'e2' } as unknown as SpaceEvent

function cloud(): Record<string, any> {
  return hoisted.cloudInstances[0] as Record<string, any>
}
function p2p(): Record<string, any> {
  return hoisted.p2pInstances[0] as Record<string, any>
}

beforeEach(() => {
  hoisted.cloudInstances.length = 0
  hoisted.p2pInstances.length = 0
})

afterEach(() => {
  vi.useRealTimers()
})

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

describe('NegotiatedTransport', () => {
  it('webRTCSupported=false 时只用 Cloud，不创建 P2P', async () => {
    const t = new NegotiatedTransport({ token: 't', webRTCSupported: false })
    await t.connect('r1')
    expect(hoisted.cloudInstances).toHaveLength(1)
    expect(hoisted.p2pInstances).toHaveLength(0)
    expect(t.kind).toBe('cloud')
  })

  it('收到 cloud hello 后创建并连接 P2P', async () => {
    const t = new NegotiatedTransport({ token: 't', webRTCSupported: true })
    await t.connect('r1')
    expect(hoisted.p2pInstances).toHaveLength(0)

    cloud().onHello('peer-1')
    await flush()

    expect(hoisted.p2pInstances).toHaveLength(1)
    expect(p2p().connect).toHaveBeenCalledWith('r1')
  })

  it('P2P ready 后发送端切到 P2P，事件不上云', async () => {
    const t = new NegotiatedTransport({ token: 't', webRTCSupported: true })
    await t.connect('r1')
    cloud().onHello('peer-1')
    await flush()

    p2p().opts.onReady()
    expect(t.kind).toBe('p2p')

    t.send(e1)
    expect(p2p().send).toHaveBeenCalledWith(e1)
    expect(cloud().send).not.toHaveBeenCalled()
  })

  it('P2P 全断后回退 Cloud，后续事件走 Cloud', async () => {
    const t = new NegotiatedTransport({ token: 't', webRTCSupported: true })
    await t.connect('r1')
    cloud().onHello('peer-1')
    await flush()
    p2p().opts.onReady()
    expect(t.kind).toBe('p2p')

    const statusCb = p2p().subscribeStatus.mock.calls[0][0] as (s: string) => void
    statusCb('offline')

    expect(t.kind).toBe('cloud')
    expect(p2p().close).toHaveBeenCalled()
    t.send(e1)
    expect(cloud().send).toHaveBeenCalledWith(e1)
  })

  it('8 秒内未 ready 则放弃 P2P，保持 Cloud', async () => {
    vi.useFakeTimers()
    const t = new NegotiatedTransport({ token: 't', webRTCSupported: true })
    await t.connect('r1')
    cloud().onHello('peer-1')
    await flush()

    vi.advanceTimersByTime(8000)
    await flush()

    expect(p2p().close).toHaveBeenCalled()
    expect(t.kind).toBe('cloud')
  })

  it('接收端同时订阅 Cloud 与 P2P 的事件', async () => {
    const t = new NegotiatedTransport({ token: 't', webRTCSupported: true })
    const received: SpaceEvent[] = []
    t.subscribe((e) => received.push(e))
    await t.connect('r1')

    const cloudCb = cloud().subscribe.mock.calls[0][0] as (e: SpaceEvent) => void
    cloudCb(e1)
    expect(received).toContainEqual(e1)

    cloud().onHello('peer-1')
    await flush()
    const p2pCb = p2p().subscribe.mock.calls[0][0] as (e: SpaceEvent) => void
    p2pCb(e2)
    expect(received).toContainEqual(e2)
  })

  it('照片只在 P2P 就绪后可用，不落到云端', async () => {
    const t = new NegotiatedTransport({ token: 't', webRTCSupported: true })
    await t.connect('r1')

    // 只有 Cloud 时明确没有照片通道，也不会把帧发给 Cloud。
    expect(t.photoLink()).toBe('none')
    expect(t.sendPhoto(new ArrayBuffer(8))).toBe(-1)
    expect(cloud().sendPhoto).not.toHaveBeenCalled()

    cloud().onHello('peer-1')
    await flush()
    p2p().opts.onReady()

    expect(t.photoLink()).toBe('p2p')
    expect(t.sendPhoto(new ArrayBuffer(8))).toBe(0)
    expect(p2p().sendPhoto).toHaveBeenCalled()
    expect(cloud().sendPhoto).not.toHaveBeenCalled()

    // P2P 断开回退 Cloud 后，照片通道随之关闭。
    const statusCb = p2p().subscribeStatus.mock.calls[0][0] as (s: string) => void
    statusCb('offline')
    expect(t.photoLink()).toBe('none')
  })
})
