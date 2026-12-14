import { z } from 'zod'

/**
 * 「照片上屏」的线上协议（D084）：控制端把压缩后的单张照片分块，经 P2P
 * DataChannel 直送显示端，显示端重组校验后本机落库。照片不经过云端，
 * 也不进入房间快照。
 *
 * 帧分两种：
 * - 控制帧：JSON 文本（复用现有 DataChannel 文本通道）。
 * - 数据帧：二进制，`[2 字节头长][JSON 头][块载荷]`，头里带传输 id 与序号。
 *   用二进制而不是 base64，避免 2MB 照片在旧机上多出 33% 的编解码开销。
 */

export const PHOTO_MAX_LONG_EDGE = 1600
export const PHOTO_JPEG_QUALITY = 0.8
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024
export const PHOTO_CHUNK_BYTES = 64 * 1024
/** 单张照片最多 32 块；也是接收端拒绝异常 meta 的上限。 */
export const PHOTO_MAX_CHUNKS = Math.ceil(PHOTO_MAX_BYTES / PHOTO_CHUNK_BYTES)
/** 缺块补发最多 3 轮，仍不全就失败，不无限重传。 */
export const PHOTO_MAX_ROUNDS = 3
/** 接收端等下一块的空闲超时；超时按缺块补发。 */
export const PHOTO_IDLE_TIMEOUT_MS = 6_000
/** 发完最后一块后等屏端确认的超时。 */
export const PHOTO_ACK_TIMEOUT_MS = 15_000

const NAME_MAX = 40
const CAPTION_MAX = 24

export interface PhotoMeta {
  id: string
  albumId: string
  name: string
  caption: string
  bytes: number
  width: number
  height: number
  sha256: string
  chunkSize: number
  chunks: number
  createdAt: number
}

const metaSchema = z
  .object({
    id: z.string().min(1).max(64),
    albumId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
    name: z.string().max(NAME_MAX),
    caption: z.string().max(CAPTION_MAX),
    bytes: z.number().int().min(1).max(PHOTO_MAX_BYTES),
    width: z.number().int().min(0).max(8192),
    height: z.number().int().min(0).max(8192),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    chunkSize: z.number().int().min(1024).max(256 * 1024),
    chunks: z.number().int().min(1).max(PHOTO_MAX_CHUNKS),
    createdAt: z.number().int().nonnegative(),
  })
  .strict()
  .refine((value) => value.chunks === Math.ceil(value.bytes / value.chunkSize), {
    message: '分块数量与总大小不匹配',
  })

const seqSchema = z.number().int().min(0).max(PHOTO_MAX_CHUNKS - 1)

const controlSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('photo-meta'), meta: metaSchema }).strict(),
  z
    .object({
      kind: z.literal('photo-nack'),
      id: z.string().min(1).max(64),
      missing: z.array(seqSchema).min(1).max(PHOTO_MAX_CHUNKS),
    })
    .strict(),
  z.object({ kind: z.literal('photo-ack'), id: z.string().min(1).max(64) }).strict(),
  z
    .object({
      kind: z.literal('photo-error'),
      id: z.string().min(1).max(64),
      reason: z.string().max(120),
    })
    .strict(),
  z.object({ kind: z.literal('photo-cancel'), id: z.string().min(1).max(64) }).strict(),
])

export type PhotoControl = z.infer<typeof controlSchema>

/** 非法帧一律丢弃：屏幕不能因为一个坏帧白屏（AGENTS.md 架构红线）。 */
export function parsePhotoControl(value: unknown): PhotoControl | null {
  const parsed = controlSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export function chunkLength(meta: PhotoMeta, seq: number): number {
  const start = seq * meta.chunkSize
  return Math.max(0, Math.min(meta.chunkSize, meta.bytes - start))
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** 数据帧：2 字节小端头长 + UTF-8 JSON 头 + 块载荷。 */
export function encodeChunkPacket(transferId: string, seq: number, payload: Uint8Array): ArrayBuffer {
  const header = encoder.encode(JSON.stringify({ i: transferId, s: seq }))
  const buffer = new ArrayBuffer(2 + header.byteLength + payload.byteLength)
  const view = new DataView(buffer)
  view.setUint16(0, header.byteLength, true)
  const bytes = new Uint8Array(buffer)
  bytes.set(header, 2)
  bytes.set(payload, 2 + header.byteLength)
  return buffer
}

export interface DecodedChunk {
  transferId: string
  seq: number
  payload: Uint8Array
}

export function decodeChunkPacket(data: ArrayBuffer): DecodedChunk | null {
  if (data.byteLength < 4) return null
  const view = new DataView(data)
  const headerLength = view.getUint16(0, true)
  if (headerLength < 2 || headerLength > 128 || 2 + headerLength > data.byteLength) return null

  let header: unknown
  try {
    header = JSON.parse(decoder.decode(new Uint8Array(data, 2, headerLength)))
  } catch {
    return null
  }
  if (!header || typeof header !== 'object') return null
  const frame = header as { i?: unknown; s?: unknown }
  if (typeof frame.i !== 'string' || frame.i.length === 0 || frame.i.length > 64) return null
  if (typeof frame.s !== 'number' || !Number.isInteger(frame.s) || frame.s < 0) return null

  return {
    transferId: frame.i,
    seq: frame.s,
    payload: new Uint8Array(data, 2 + headerLength),
  }
}

export type PhotoWireFrame =
  | { kind: 'control'; control: PhotoControl }
  | { kind: 'chunk'; chunk: DecodedChunk }

/** DataChannel 上收到的裸帧解码：字符串当控制帧，ArrayBuffer 当数据帧。 */
export function decodePhotoFrame(data: string | ArrayBuffer): PhotoWireFrame | null {
  if (typeof data === 'string') {
    let parsed: unknown
    try {
      parsed = JSON.parse(data)
    } catch {
      return null
    }
    const control = parsePhotoControl(parsed)
    return control ? { kind: 'control', control } : null
  }

  const chunk = decodeChunkPacket(data)
  return chunk ? { kind: 'chunk', chunk } : null
}

export function missingSequences(seen: ReadonlySet<number>, total: number): number[] {
  const missing: number[] = []
  for (let seq = 0; seq < total; seq += 1) {
    if (!seen.has(seq)) missing.push(seq)
  }
  return missing
}

export function progressRatio(done: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(1, Math.max(0, done / total))
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function digestSha256(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null
  // 复制成独立 ArrayBuffer 再摘要：避免 SharedArrayBuffer 与视图偏移让 digest 拒收。
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(data))
  return new Uint8Array(digest)
}

/** 返回十六进制 SHA-256；浏览器不支持 SubtleCrypto 时返回 null（需要 HTTPS）。 */
export async function sha256Hex(data: Uint8Array): Promise<string | null> {
  const digest = await digestSha256(data)
  if (!digest) return null
  let hex = ''
  for (const byte of digest) hex += byte.toString(16).padStart(2, '0')
  return hex
}

/** 显示端重组：按序号写进同一块预分配缓冲，缺块只补缺的那几块。 */
export class PhotoAssembler {
  readonly meta: PhotoMeta
  private readonly buffer: Uint8Array
  private readonly seen = new Set<number>()
  private received = 0

  constructor(meta: PhotoMeta) {
    this.meta = meta
    this.buffer = new Uint8Array(meta.bytes)
  }

  get receivedBytes(): number {
    return this.received
  }

  get receivedChunks(): number {
    return this.seen.size
  }

  get totalChunks(): number {
    return this.meta.chunks
  }

  /** 返回 false 表示这一块不能收（序号越界、重复、长度不符）。 */
  addChunk(seq: number, payload: Uint8Array): boolean {
    if (!Number.isInteger(seq) || seq < 0 || seq >= this.meta.chunks) return false
    if (this.seen.has(seq)) return false

    const expected = chunkLength(this.meta, seq)
    if (payload.byteLength !== expected) return false

    this.buffer.set(payload, seq * this.meta.chunkSize)
    this.seen.add(seq)
    this.received += payload.byteLength
    return true
  }

  missing(): number[] {
    return missingSequences(this.seen, this.meta.chunks)
  }

  complete(): boolean {
    return this.seen.size === this.meta.chunks && this.received === this.meta.bytes
  }

  bytes(): Uint8Array | null {
    return this.complete() ? this.buffer : null
  }
}

export type PhotoVerifyResult = { ok: true; bytes: Uint8Array } | { ok: false; reason: string }

/** 长度与 SHA-256 都通过才交给数据层落库。 */
export async function verifyPhoto(assembler: PhotoAssembler): Promise<PhotoVerifyResult> {
  const bytes = assembler.bytes()
  if (!bytes) return { ok: false, reason: '照片分块不完整' }

  const actual = await sha256Hex(bytes)
  if (!actual) return { ok: false, reason: '这台设备不支持照片校验（需要 HTTPS）' }
  if (actual !== assembler.meta.sha256) return { ok: false, reason: '照片校验失败' }
  return { ok: true, bytes }
}

export interface PhotoChunkSender {
  sendChunk: (packet: ArrayBuffer) => boolean
}

export interface PumpPhotoOptions {
  meta: PhotoMeta
  payload: Uint8Array
  sender: PhotoChunkSender
  /** 只发这些序号（补发）；不传则全量发送。 */
  sequences?: number[]
  isCancelled?: () => boolean
  onProgress?: (sentBytes: number, resent: boolean) => void
  /** 每块后让出主线程：旧机上进度与取消才跟得上。 */
  yieldTo?: () => Promise<void>
}

export type PumpPhotoResult = 'done' | 'cancelled' | 'closed'

const defaultYield = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

export async function pumpPhotoChunks(options: PumpPhotoOptions): Promise<PumpPhotoResult> {
  const { meta, payload, sender, isCancelled, onProgress, yieldTo = defaultYield } = options
  const sequences = options.sequences ?? Array.from({ length: meta.chunks }, (_, seq) => seq)
  const resent = options.sequences !== undefined
  let sent = 0

  for (const seq of sequences) {
    if (isCancelled?.()) return 'cancelled'
    const start = seq * meta.chunkSize
    const end = start + chunkLength(meta, seq)
    const packet = encodeChunkPacket(meta.id, seq, payload.subarray(start, end))
    if (!sender.sendChunk(packet)) return 'closed'
    sent += end - start
    onProgress?.(sent, resent)
    await yieldTo()
  }

  return isCancelled?.() ? 'cancelled' : 'done'
}
