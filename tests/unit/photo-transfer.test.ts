import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chunkLength,
  decodeChunkPacket,
  decodePhotoFrame,
  encodeChunkPacket,
  formatBytes,
  missingSequences,
  parsePhotoControl,
  PHOTO_CHUNK_BYTES,
  PHOTO_IDLE_TIMEOUT_MS,
  PhotoAssembler,
  progressRatio,
  pumpPhotoChunks,
  sha256Hex,
  verifyPhoto,
} from '../../src/core/photoTransfer'
import type { PhotoMeta } from '../../src/core/photoTransfer'
import {
  startPhotoInbox,
  stopPhotoInbox,
  subscribeReceivedPhoto,
} from '../../src/data/client/photoInbox'
import type { ReceivedPhoto } from '../../src/data/client/photoInbox'
import { sendPhotoToSpace, setPhotoBridge } from '../../src/data/client/photoShip'
import type { PhotoBridge, PhotoSendState, PreparedPhoto } from '../../src/data/client/photoShip'
import { loadSharedPhotos } from '../../src/data/client/sharedPhotos'
import type { PhotoLink } from '../../src/transport/types'

/** 伪随机载荷：内容不可压缩，分块与哈希都按真实字节走。 */
function makeBytes(size: number, seed = 11): Uint8Array {
  const bytes = new Uint8Array(size)
  let state = seed >>> 0
  for (let index = 0; index < size; index += 1) {
    state = (state * 1664525 + 1013904223) >>> 0
    bytes[index] = state & 0xff
  }
  return bytes
}

async function makeMeta(bytes: Uint8Array, albumId = 'shared'): Promise<PhotoMeta> {
  const sha256 = await sha256Hex(bytes)
  if (!sha256) throw new Error('需要 SubtleCrypto')
  return {
    id: 'photo_test_1',
    albumId,
    name: '窗外.jpg',
    caption: '窗外',
    bytes: bytes.byteLength,
    width: 800,
    height: 600,
    sha256,
    chunkSize: PHOTO_CHUNK_BYTES,
    chunks: Math.ceil(bytes.byteLength / PHOTO_CHUNK_BYTES),
    createdAt: 1_700_000_000_000,
  }
}

function preparedPhoto(bytes: Uint8Array): PreparedPhoto {
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
    width: 800,
    height: 600,
    name: '窗外.jpg',
    caption: '窗外',
  }
}

function parseControls(frames: ReadonlyArray<string | ArrayBuffer>) {
  return frames
    .filter((frame): frame is string => typeof frame === 'string')
    .map((frame) => parsePhotoControl(JSON.parse(frame) as unknown))
    .filter((frame) => frame !== null)
}

/** 一条假 DataChannel：send 记账，deliver 把帧喂给本端订阅者。 */
function createLink(link: PhotoLink = 'p2p') {
  const sent: Array<string | ArrayBuffer> = []
  const handlers = new Set<(frame: string | ArrayBuffer) => void>()
  const bridge: PhotoBridge = {
    link: () => link,
    send: (frame) => {
      sent.push(frame)
      return 0
    },
    subscribe: (handler) => {
      handlers.add(handler)
      return () => {
        handlers.delete(handler)
      }
    },
  }
  return {
    bridge,
    sent,
    chunks: () => sent.filter((frame): frame is ArrayBuffer => typeof frame !== 'string'),
    controls: () => parseControls(sent),
    deliver: (frame: string | ArrayBuffer) => {
      for (const handler of handlers) handler(frame)
    },
  }
}

async function waitFor(check: () => boolean, timeoutMs = 4_000): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('等待超时')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

describe('照片分块帧', () => {
  it('编码后能原样解出传输 id、序号与载荷', () => {
    const payload = makeBytes(1024, 3)
    const decoded = decodeChunkPacket(encodeChunkPacket('photo_abc', 4, payload))

    expect(decoded).not.toBeNull()
    expect(decoded?.transferId).toBe('photo_abc')
    expect(decoded?.seq).toBe(4)
    expect(Array.from(decoded?.payload ?? [])).toEqual(Array.from(payload))
  })

  it('头长越界或空帧一律丢弃，不抛错', () => {
    expect(decodeChunkPacket(new ArrayBuffer(0))).toBeNull()
    expect(decodeChunkPacket(new ArrayBuffer(3))).toBeNull()

    const broken = new Uint8Array(8)
    broken[0] = 0xff
    broken[1] = 0xff
    expect(decodeChunkPacket(broken.buffer)).toBeNull()
  })

  it('字符串按控制帧解析，未知帧与非 JSON 返回 null', () => {
    const meta = {
      kind: 'photo-meta',
      meta: {
        id: 'p1',
        albumId: 'default',
        name: 'a.jpg',
        caption: 'a',
        bytes: 1,
        width: 1,
        height: 1,
        sha256: 'a'.repeat(64),
        chunkSize: 1024,
        chunks: 1,
        createdAt: 1,
      },
    }
    expect(decodePhotoFrame(JSON.stringify(meta))?.kind).toBe('control')
    expect(decodePhotoFrame('not json')).toBeNull()
    expect(decodePhotoFrame(JSON.stringify({ kind: 'ping' }))).toBeNull()
  })
})

describe('照片 meta 校验', () => {
  it('分块数量与总大小不一致时拒绝', () => {
    const bad = {
      kind: 'photo-meta',
      meta: {
        id: 'p1',
        albumId: 'default',
        name: 'a.jpg',
        caption: 'a',
        bytes: 100_000,
        width: 1,
        height: 1,
        sha256: 'b'.repeat(64),
        chunkSize: PHOTO_CHUNK_BYTES,
        chunks: 1,
        createdAt: 1,
      },
    }
    expect(parsePhotoControl(bad)).toBeNull()
  })

  it('超过 2 MB 或 albumId 非法时拒绝', () => {
    const base = {
      kind: 'photo-meta',
      meta: {
        id: 'p1',
        albumId: 'Default Album',
        name: 'a.jpg',
        caption: 'a',
        bytes: 3 * 1024 * 1024,
        width: 1,
        height: 1,
        sha256: 'b'.repeat(64),
        chunkSize: PHOTO_CHUNK_BYTES,
        chunks: 48,
        createdAt: 1,
      },
    }
    expect(parsePhotoControl(base)).toBeNull()
  })
})

describe('照片重组与校验', () => {
  it('乱序到达也能拼回原图，缺块只补缺的那几块', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES * 2 + 123)
    const meta = await makeMeta(bytes)
    const assembler = new PhotoAssembler(meta)

    expect(assembler.addChunk(2, bytes.subarray(2 * PHOTO_CHUNK_BYTES))).toBe(true)
    expect(assembler.addChunk(0, bytes.subarray(0, PHOTO_CHUNK_BYTES))).toBe(true)
    expect(assembler.missing()).toEqual([1])
    expect(assembler.complete()).toBe(false)

    expect(assembler.addChunk(1, bytes.subarray(PHOTO_CHUNK_BYTES, 2 * PHOTO_CHUNK_BYTES))).toBe(
      true,
    )
    expect(assembler.complete()).toBe(true)
    expect(assembler.receivedBytes).toBe(bytes.byteLength)

    const verified = await verifyPhoto(assembler)
    expect(verified.ok).toBe(true)
    if (verified.ok) expect(Array.from(verified.bytes)).toEqual(Array.from(bytes))
  })

  it('重复块、越界序号与长度不符的块都不收', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES * 2)
    const meta = await makeMeta(bytes)
    const assembler = new PhotoAssembler(meta)

    expect(assembler.addChunk(0, bytes.subarray(0, PHOTO_CHUNK_BYTES))).toBe(true)
    expect(assembler.addChunk(0, bytes.subarray(0, PHOTO_CHUNK_BYTES))).toBe(false)
    expect(assembler.addChunk(9, bytes.subarray(0, 10))).toBe(false)
    expect(assembler.addChunk(1, bytes.subarray(0, 10))).toBe(false)
  })

  it('篡改一个字节后 SHA-256 校验失败', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES + 10)
    const meta = await makeMeta(bytes)
    const assembler = new PhotoAssembler(meta)
    assembler.addChunk(0, bytes.subarray(0, PHOTO_CHUNK_BYTES))
    const tail = new Uint8Array(bytes.subarray(PHOTO_CHUNK_BYTES))
    tail[0] = (tail[0] ?? 0) ^ 0xff
    assembler.addChunk(1, tail)

    const verified = await verifyPhoto(assembler)
    expect(verified.ok).toBe(false)
    if (!verified.ok) expect(verified.reason).toBe('照片校验失败')
  })

  it('缺块时不会通过校验', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES * 2)
    const meta = await makeMeta(bytes)
    const assembler = new PhotoAssembler(meta)
    assembler.addChunk(0, bytes.subarray(0, PHOTO_CHUNK_BYTES))

    const verified = await verifyPhoto(assembler)
    expect(verified.ok).toBe(false)
    if (!verified.ok) expect(verified.reason).toBe('照片分块不完整')
  })

  it('进度与缺块序列按序号稳定输出', () => {
    const metaLike: PhotoMeta = {
      id: 'p',
      albumId: 'default',
      name: 'a.jpg',
      caption: 'a',
      bytes: 6,
      width: 1,
      height: 1,
      sha256: 'c'.repeat(64),
      chunkSize: 4,
      chunks: 2,
      createdAt: 1,
    }
    expect(missingSequences(new Set([0, 2]), 4)).toEqual([1, 3])
    expect(missingSequences(new Set([0, 1, 2]), 3)).toEqual([])
    expect(progressRatio(1, 4)).toBe(0.25)
    expect(progressRatio(9, 4)).toBe(1)
    expect(progressRatio(1, 0)).toBe(0)
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB')
    expect(chunkLength(metaLike, 0)).toBe(4)
    expect(chunkLength(metaLike, 1)).toBe(2)
  })
})

describe('发送端分块泵', () => {
  it('按 64 KB 切块发送并回报进度', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES * 2 + 5)
    const meta = await makeMeta(bytes)
    const sent: ArrayBuffer[] = []
    const progress: number[] = []

    const result = await pumpPhotoChunks({
      meta,
      payload: bytes,
      sender: {
        sendChunk: (packet) => {
          sent.push(packet)
          return true
        },
      },
      onProgress: (count) => progress.push(count),
      yieldTo: () => Promise.resolve(),
    })

    expect(result).toBe('done')
    expect(sent).toHaveLength(3)
    expect(progress).toEqual([PHOTO_CHUNK_BYTES, PHOTO_CHUNK_BYTES * 2, bytes.byteLength])
    expect(decodeChunkPacket(sent[2]!)?.payload.byteLength).toBe(5)
  })

  it('取消后立刻停下，不再继续发块', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES * 2)
    const meta = await makeMeta(bytes)
    let sent = 0
    let cancelled = false

    const result = await pumpPhotoChunks({
      meta,
      payload: bytes,
      sender: {
        sendChunk: () => {
          sent += 1
          cancelled = true
          return true
        },
      },
      isCancelled: () => cancelled,
      yieldTo: () => Promise.resolve(),
    })

    expect(result).toBe('cancelled')
    expect(sent).toBe(1)
  })
})

describe('控制端发送（mock P2P）', () => {
  beforeEach(() => {
    setPhotoBridge(null)
  })
  afterEach(() => {
    setPhotoBridge(null)
    vi.useRealTimers()
  })

  it('没有直连时给出可读提示，不静默失败', async () => {
    const link = createLink('none')
    setPhotoBridge(link.bridge)
    const states: PhotoSendState[] = []

    sendPhotoToSpace({
      photo: preparedPhoto(makeBytes(1024)),
      albumId: 'default',
      onState: (state) => states.push(state),
    })

    await waitFor(() => states.at(-1)?.phase === 'waiting-link')
    expect(states.at(-1)?.message).toContain('局域网直连')
    expect(link.chunks()).toHaveLength(0)
  })

  it('按 NACK 只补发缺失块，收到 ACK 后完成', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES * 2 + 64, 21)
    const link = createLink()
    setPhotoBridge(link.bridge)
    const states: PhotoSendState[] = []

    sendPhotoToSpace({
      photo: preparedPhoto(bytes),
      albumId: 'default',
      onState: (state) => states.push(state),
    })

    await waitFor(() => link.chunks().length === 3)
    const metaFrame = link.controls()[0]
    expect(metaFrame?.kind).toBe('photo-meta')
    if (metaFrame?.kind !== 'photo-meta') throw new Error('缺少 meta')
    expect(metaFrame.meta.sha256).toBe(await sha256Hex(bytes))
    expect(metaFrame.meta.chunks).toBe(3)

    // 屏端只丢了第 1 块。
    link.deliver(JSON.stringify({ kind: 'photo-nack', id: metaFrame.meta.id, missing: [1] }))
    await waitFor(() => link.chunks().length === 4)
    const resent = decodeChunkPacket(link.chunks()[3]!)
    expect(resent?.seq).toBe(1)

    link.deliver(JSON.stringify({ kind: 'photo-ack', id: metaFrame.meta.id }))
    await waitFor(() => states.at(-1)?.phase === 'done')
    expect(states.at(-1)?.rounds).toBe(1)
    expect(states.at(-1)?.ratio).toBe(1)
  })

  it('取消会通知屏端丢弃半截缓冲', async () => {
    const link = createLink()
    setPhotoBridge(link.bridge)
    const states: PhotoSendState[] = []

    const handle = sendPhotoToSpace({
      photo: preparedPhoto(makeBytes(PHOTO_CHUNK_BYTES * 3, 5)),
      albumId: 'default',
      onState: (state) => states.push(state),
    })

    await waitFor(() => link.controls().length > 0)
    handle.cancel()

    await waitFor(() => states.at(-1)?.phase === 'cancelled')
    const cancel = link.controls().find((frame) => frame?.kind === 'photo-cancel')
    expect(cancel).toBeTruthy()
  })
})

describe('显示端接收（mock P2P）', () => {
  beforeEach(() => {
    setPhotoBridge(null)
  })
  afterEach(() => {
    stopPhotoInbox()
    setPhotoBridge(null)
    vi.useRealTimers()
  })

  it('缺块时请求补发，收齐后校验落库，同一张不重复存', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES * 2 + 32, 9)
    const meta = await makeMeta(bytes, 'shared_e2e')
    const link = createLink()
    setPhotoBridge(link.bridge)
    startPhotoInbox()
    const received: ReceivedPhoto[] = []
    const stop = subscribeReceivedPhoto((photo) => received.push(photo))

    vi.useFakeTimers()
    link.deliver(JSON.stringify({ kind: 'photo-meta', meta }))
    link.deliver(encodeChunkPacket(meta.id, 0, bytes.subarray(0, PHOTO_CHUNK_BYTES)))
    link.deliver(
      encodeChunkPacket(meta.id, 2, bytes.subarray(2 * PHOTO_CHUNK_BYTES)),
    )

    // 空闲超时后按缺块补发，而不是整张重来。
    await vi.advanceTimersByTimeAsync(PHOTO_IDLE_TIMEOUT_MS + 10)
    const nack = link.controls().find((frame) => frame?.kind === 'photo-nack')
    expect(nack?.kind).toBe('photo-nack')
    if (nack?.kind !== 'photo-nack') throw new Error('缺少 nack')
    expect(nack.missing).toEqual([1])

    vi.useRealTimers()
    link.deliver(
      encodeChunkPacket(meta.id, 1, bytes.subarray(PHOTO_CHUNK_BYTES, 2 * PHOTO_CHUNK_BYTES)),
    )

    await waitFor(() => received.length === 1)
    expect(link.controls().some((frame) => frame?.kind === 'photo-ack')).toBe(true)
    expect(received[0]?.duplicate).toBe(false)
    expect(received[0]?.albumId).toBe('shared_e2e')

    const stored = await loadSharedPhotos()
    const shared = stored.filter((photo) => photo.albumId === 'shared_e2e')
    expect(shared).toHaveLength(1)
    expect(shared[0]?.bytes).toBe(bytes.byteLength)

    // 同一张再发一次：回 ack 但不重复落库。
    link.deliver(JSON.stringify({ kind: 'photo-meta', meta }))
    link.deliver(encodeChunkPacket(meta.id, 0, bytes.subarray(0, PHOTO_CHUNK_BYTES)))
    link.deliver(
      encodeChunkPacket(meta.id, 1, bytes.subarray(PHOTO_CHUNK_BYTES, 2 * PHOTO_CHUNK_BYTES)),
    )
    link.deliver(encodeChunkPacket(meta.id, 2, bytes.subarray(2 * PHOTO_CHUNK_BYTES)))

    await waitFor(() => received.length === 2)
    expect(received[1]?.duplicate).toBe(true)
    const afterDuplicate = await loadSharedPhotos()
    expect(afterDuplicate.filter((photo) => photo.albumId === 'shared_e2e')).toHaveLength(1)

    stop()
  })

  it('块内容被改坏时请求整张重收，超过 3 轮回报错误', async () => {
    const bytes = makeBytes(PHOTO_CHUNK_BYTES, 17)
    const meta = await makeMeta(bytes, 'shared_bad')
    const link = createLink()
    setPhotoBridge(link.bridge)
    startPhotoInbox()

    const broken = new Uint8Array(bytes)
    broken[0] = (broken[0] ?? 0) ^ 0xff

    for (let round = 1; round <= 4; round += 1) {
      link.deliver(JSON.stringify({ kind: 'photo-meta', meta }))
      link.deliver(encodeChunkPacket(meta.id, 0, broken))
      // 每轮等自己的结论（补发请求或最终错误），避免重叠的校验互相覆盖。
      await waitFor(
        () =>
          link
            .controls()
            .filter((frame) => frame?.kind === 'photo-nack' || frame?.kind === 'photo-error')
            .length >= round,
      )
    }

    await waitFor(() => link.controls().some((frame) => frame?.kind === 'photo-error'))
    const stored = await loadSharedPhotos()
    expect(stored.filter((photo) => photo.albumId === 'shared_bad')).toHaveLength(0)
  })
})
