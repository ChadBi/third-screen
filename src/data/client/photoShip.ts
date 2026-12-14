import {
  formatBytes,
  parsePhotoControl,
  PHOTO_ACK_TIMEOUT_MS,
  PHOTO_CHUNK_BYTES,
  PHOTO_JPEG_QUALITY,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_LONG_EDGE,
  PHOTO_MAX_ROUNDS,
  progressRatio,
  pumpPhotoChunks,
  chunkLength,
  sha256Hex,
} from '../../core/photoTransfer'
import type { PhotoControl, PhotoMeta } from '../../core/photoTransfer'
import type { PhotoLink } from '../../transport/types'
import { newId } from './idb'

/**
 * 控制端「照片上屏」的发送侧（D084）。
 * 只有用户显式点「发送到屏幕」才会调到这里；不扫相册、不同步整个图库。
 * 传输只在 P2P 直连上发生，没有直连就明确失败并提示重试，不静默、不落云。
 */

export interface PhotoBridge {
  link: () => PhotoLink
  /** 返回通道缓冲字节数；-1 表示没有可用直连。 */
  send: (frame: string | ArrayBuffer) => number
  subscribe: (handler: (frame: string | ArrayBuffer) => void) => () => void
}

let bridge: PhotoBridge | null = null

export function setPhotoBridge(next: PhotoBridge | null): void {
  bridge = next
}

export function photoLink(): PhotoLink {
  return bridge?.link() ?? 'none'
}

/** 接收侧复用同一条直连；没有直连时返回 -1，由调用方提示。 */
export function sendPhotoFrame(frame: string | ArrayBuffer): number {
  return bridge?.send(frame) ?? -1
}

export function subscribePhotoFrame(
  handler: (frame: string | ArrayBuffer) => void,
): () => void {
  return bridge?.subscribe(handler) ?? (() => {})
}

export interface PreparedPhoto {
  blob: Blob
  width: number
  height: number
  name: string
  caption: string
}

export type PrepareResult = { ok: true; photo: PreparedPhoto } | { ok: false; reason: string }

function photoName(file: File): string {
  return (file.name || '照片').slice(0, 40)
}

function photoCaption(file: File): string {
  return (file.name || '照片').replace(/\.[^.]+$/, '').slice(0, 20)
}

/**
 * 控制端压缩口径：最长边 ≤1600px、JPEG 0.8、单张 ≤2 MB（D084）。
 * 超过上限就明确拒绝，不在用户不知情时继续降质。
 */
export async function preparePhotoForSend(file: File): Promise<PrepareResult> {
  if (!file.type.startsWith('image/')) return { ok: false, reason: '只能发送图片' }

  const name = photoName(file)
  const caption = photoCaption(file)

  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    if (file.size > PHOTO_MAX_BYTES) {
      return { ok: false, reason: `照片 ${formatBytes(file.size)}，超过 2 MB 上限` }
    }
    return { ok: true, photo: { blob: file, width: 0, height: 0, name, caption } }
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return { ok: false, reason: '这张图片读不出来，换一张试试' }
  }

  try {
    const scale = Math.min(1, PHOTO_MAX_LONG_EDGE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return { ok: false, reason: '这台设备无法压缩照片' }
    context.drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', PHOTO_JPEG_QUALITY)
    })
    if (!blob) return { ok: false, reason: '照片压缩失败，换一张试试' }
    if (blob.size > PHOTO_MAX_BYTES) {
      return { ok: false, reason: `压缩后 ${formatBytes(blob.size)}，仍超过 2 MB 上限` }
    }

    return { ok: true, photo: { blob, width, height, name, caption } }
  } finally {
    bitmap.close()
  }
}

export type PhotoSendPhase =
  | 'idle'
  | 'waiting-link'
  | 'sending'
  | 'verifying'
  | 'done'
  | 'failed'
  | 'cancelled'

export interface PhotoSendState {
  phase: PhotoSendPhase
  ratio: number
  sentBytes: number
  totalBytes: number
  message: string
  /** 已补发轮次，0 表示一次成功。 */
  rounds: number
  durationMs: number
}

export interface PhotoSendHandle {
  cancel: () => void
}

export const EMPTY_SEND_STATE: PhotoSendState = {
  phase: 'idle',
  ratio: 0,
  sentBytes: 0,
  totalBytes: 0,
  message: '',
  rounds: 0,
  durationMs: 0,
}

export interface SendPhotoInput {
  photo: PreparedPhoto
  albumId: string
  onState: (state: PhotoSendState) => void
}

export function sendPhotoToSpace(input: SendPhotoInput): PhotoSendHandle {
  const { photo, albumId, onState } = input
  const startedAt = Date.now()

  let state: PhotoSendState = { ...EMPTY_SEND_STATE }
  let cancelled = false
  let settled = false
  let transferId = ''
  let unsubscribe: (() => void) | null = null
  let waiter: ((control: PhotoControl) => void) | null = null
  let ackTimer: ReturnType<typeof setTimeout> | null = null

  const push = (patch: Partial<PhotoSendState>): void => {
    state = { ...state, ...patch, durationMs: Date.now() - startedAt }
    onState(state)
  }

  const clearAckTimer = (): void => {
    if (ackTimer !== null) {
      clearTimeout(ackTimer)
      ackTimer = null
    }
  }

  const finish = (): void => {
    settled = true
    clearAckTimer()
    unsubscribe?.()
    unsubscribe = null
    waiter = null
  }

  const fail = (message: string): void => {
    push({ phase: 'failed', message })
    finish()
  }

  const link = bridge
  if (!link) {
    push({ phase: 'waiting-link', message: '还没有局域网直连，请稍后重试' })
    return { cancel: () => {} }
  }

  unsubscribe = link.subscribe((frame) => {
    if (typeof frame !== 'string' || !waiter) return
    let parsed: unknown
    try {
      parsed = JSON.parse(frame)
    } catch {
      return
    }
    const control = parsePhotoControl(parsed)
    if (!control || control.kind === 'photo-meta') return
    if (control.id !== transferId) return
    const resolve = waiter
    waiter = null
    clearAckTimer()
    resolve(control)
  })

  const awaitControl = (timeoutMs: number): Promise<PhotoControl | 'timeout'> =>
    new Promise((resolve) => {
      waiter = resolve
      ackTimer = setTimeout(() => {
        if (!waiter) return
        waiter = null
        resolve('timeout')
      }, timeoutMs)
    })

  const sender = {
    sendChunk: (packet: ArrayBuffer): boolean => link.send(packet) >= 0,
  }

  const run = async (): Promise<void> => {
    if (photoLink() !== 'p2p') {
      push({
        phase: 'waiting-link',
        message: '还没有局域网直连：让屏端加入同一空间并保持同一 WiFi，然后重试',
      })
      finish()
      return
    }

    const bytes = new Uint8Array(await photo.blob.arrayBuffer())
    if (bytes.byteLength === 0) {
      fail('照片是空的，换一张试试')
      return
    }
    if (bytes.byteLength > PHOTO_MAX_BYTES) {
      fail(`照片 ${formatBytes(bytes.byteLength)}，超过 2 MB 上限`)
      return
    }

    push({ phase: 'sending', totalBytes: bytes.byteLength, message: '正在校验照片…' })
    const sha256 = await sha256Hex(bytes)
    if (!sha256) {
      fail('这台设备不支持照片校验（需要 HTTPS 打开）')
      return
    }

    transferId = newId('photo')
    const meta: PhotoMeta = {
      id: transferId,
      albumId,
      name: photo.name,
      caption: photo.caption,
      bytes: bytes.byteLength,
      width: photo.width,
      height: photo.height,
      sha256,
      chunkSize: PHOTO_CHUNK_BYTES,
      chunks: Math.ceil(bytes.byteLength / PHOTO_CHUNK_BYTES),
      createdAt: Date.now(),
    }

    if (link.send(JSON.stringify({ kind: 'photo-meta', meta })) < 0) {
      fail('直连已断开，请重试')
      return
    }

    const first = await pumpPhotoChunks({
      meta,
      payload: bytes,
      sender,
      isCancelled: () => cancelled,
      onProgress: (sent) => {
        push({
          phase: 'sending',
          ratio: progressRatio(sent, meta.bytes),
          sentBytes: sent,
          message: `正在传照片 ${Math.round(progressRatio(sent, meta.bytes) * 100)}%`,
        })
      },
    })
    if (cancelled || first === 'cancelled') return
    if (first === 'closed') {
      fail('直连已断开，请重试')
      return
    }

    push({ phase: 'verifying', ratio: 1, sentBytes: meta.bytes, message: '等待屏端校验…' })

    let rounds = 0
    let control = await awaitControl(PHOTO_ACK_TIMEOUT_MS)

    // 缺块补发：只重发缺的那几块，最多 3 轮。
    while (control !== 'timeout' && control.kind === 'photo-nack') {
      rounds += 1
      if (rounds > PHOTO_MAX_ROUNDS) {
        fail('补发 3 次仍不完整，请重试')
        return
      }
      if (cancelled) return

      const missing = control.missing
      const missingBytes = missing.reduce((sum, seq) => sum + chunkLength(meta, seq), 0)
      const baseBytes = Math.max(0, meta.bytes - missingBytes)
      push({
        phase: 'sending',
        rounds,
        message: `屏端缺少 ${missing.length} 块，正在补发`,
      })

      const resent = await pumpPhotoChunks({
        meta,
        payload: bytes,
        sender,
        sequences: missing,
        isCancelled: () => cancelled,
        onProgress: (sent) => {
          push({
            ratio: progressRatio(baseBytes + sent, meta.bytes),
            sentBytes: baseBytes + sent,
            message: `正在补发 ${missing.length} 块`,
          })
        },
      })
      if (cancelled || resent === 'cancelled') return
      if (resent === 'closed') {
        fail('直连已断开，请重试')
        return
      }

      push({ phase: 'verifying', ratio: 1, sentBytes: meta.bytes, message: '等待屏端校验…' })
      control = await awaitControl(PHOTO_ACK_TIMEOUT_MS)
    }

    if (cancelled) return
    if (control === 'timeout') {
      fail('屏端没有确认，请重试')
      return
    }
    if (control.kind === 'photo-error') {
      fail(control.reason || '屏端校验失败，请重试')
      return
    }
    if (control.kind === 'photo-cancel') {
      push({ phase: 'cancelled', message: '已取消' })
      finish()
      return
    }

    push({
      phase: 'done',
      ratio: 1,
      sentBytes: meta.bytes,
      rounds,
      message: `已发送到屏幕 · ${formatBytes(meta.bytes)}`,
    })
    finish()
  }

  void run().catch((error: unknown) => {
    fail(error instanceof Error ? error.message : '发送失败，请重试')
  })

  return {
    cancel: () => {
      if (settled || cancelled) return
      cancelled = true
      if (transferId) link.send(JSON.stringify({ kind: 'photo-cancel', id: transferId }))
      const resolve = waiter
      waiter = null
      clearAckTimer()
      resolve?.({ kind: 'photo-cancel', id: transferId })
      push({ phase: 'cancelled', message: '已取消发送' })
      finish()
    },
  }
}
