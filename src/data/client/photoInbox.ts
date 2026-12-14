import {
  decodePhotoFrame,
  parsePhotoControl,
  PHOTO_IDLE_TIMEOUT_MS,
  PHOTO_MAX_ROUNDS,
  PhotoAssembler,
  verifyPhoto,
} from '../../core/photoTransfer'
import type { PhotoControl, PhotoMeta } from '../../core/photoTransfer'
import { sendPhotoFrame, subscribePhotoFrame } from './photoShip'
import { storeSharedPhoto } from './sharedPhotos'

/**
 * 显示端接收照片（D083）：按序号重组 → 校验长度与 SHA-256 → 本机落库。
 * 缺块按序号补发请求，最多 3 轮；任何异常都回 photo-error，不让发送端干等。
 */

export interface ReceivedPhoto {
  albumId: string
  name: string
  bytes: number
  width: number
  height: number
  /** 内容哈希已存在，本次没有重复写盘。 */
  duplicate: boolean
  durationMs: number
}

type Listener = (photo: ReceivedPhoto) => void

const listeners = new Set<Listener>()

export function subscribeReceivedPhoto(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

interface ActiveTransfer {
  meta: PhotoMeta
  assembler: PhotoAssembler
  rounds: number
  startedAt: number
  timer: ReturnType<typeof setTimeout> | null
}

let active: ActiveTransfer | null = null
let unsubscribe: (() => void) | null = null

function clearTimer(transfer: ActiveTransfer): void {
  if (transfer.timer !== null) {
    clearTimeout(transfer.timer)
    transfer.timer = null
  }
}

function dropActive(): void {
  if (!active) return
  clearTimer(active)
  active = null
}

function sendControl(frame: PhotoControl): void {
  sendPhotoFrame(JSON.stringify(frame))
}

function armIdle(transfer: ActiveTransfer): void {
  clearTimer(transfer)
  transfer.timer = setTimeout(() => {
    transfer.timer = null
    void onIdle(transfer)
  }, PHOTO_IDLE_TIMEOUT_MS)
}

async function onIdle(transfer: ActiveTransfer): Promise<void> {
  if (active !== transfer) return
  if (transfer.assembler.complete()) {
    await finalize(transfer)
    return
  }

  transfer.rounds += 1
  if (transfer.rounds > PHOTO_MAX_ROUNDS) {
    sendControl({
      kind: 'photo-error',
      id: transfer.meta.id,
      reason: `接收超时，缺少 ${transfer.assembler.missing().length} 块`,
    })
    dropActive()
    return
  }

  sendControl({
    kind: 'photo-nack',
    id: transfer.meta.id,
    missing: transfer.assembler.missing(),
  })
  armIdle(transfer)
}

async function finalize(transfer: ActiveTransfer): Promise<void> {
  clearTimer(transfer)
  if (active !== transfer) return

  const verified = await verifyPhoto(transfer.assembler)
  if (active !== transfer) return

  if (!verified.ok) {
    transfer.rounds += 1
    if (transfer.rounds > PHOTO_MAX_ROUNDS) {
      sendControl({ kind: 'photo-error', id: transfer.meta.id, reason: verified.reason })
      dropActive()
      return
    }
    // 校验失败按「全部重收」处理：清掉已收到的块，避免坏块一直留在缓冲里。
    transfer.assembler = new PhotoAssembler(transfer.meta)
    sendControl({
      kind: 'photo-nack',
      id: transfer.meta.id,
      missing: transfer.assembler.missing(),
    })
    armIdle(transfer)
    return
  }

  const meta = transfer.meta
  const durationMs = Date.now() - transfer.startedAt
  let duplicate = false
  try {
    const stored = await storeSharedPhoto(meta, verified.bytes)
    duplicate = !stored.stored
  } catch {
    sendControl({ kind: 'photo-error', id: meta.id, reason: '屏端保存失败' })
    dropActive()
    return
  }

  sendControl({ kind: 'photo-ack', id: meta.id })
  dropActive()

  for (const listener of listeners) {
    listener({
      albumId: meta.albumId,
      name: meta.name,
      bytes: meta.bytes,
      width: meta.width,
      height: meta.height,
      duplicate,
      durationMs,
    })
  }
}

function begin(meta: PhotoMeta): void {
  if (active && active.meta.id === meta.id) return
  dropActive()
  const transfer: ActiveTransfer = {
    meta,
    assembler: new PhotoAssembler(meta),
    rounds: 0,
    startedAt: Date.now(),
    timer: null,
  }
  active = transfer
  armIdle(transfer)
}

function handleFrame(frame: string | ArrayBuffer): void {
  if (typeof frame === 'string') {
    let parsed: unknown
    try {
      parsed = JSON.parse(frame)
    } catch {
      return
    }
    const control = parsePhotoControl(parsed)
    if (!control) return
    if (control.kind === 'photo-meta') {
      begin(control.meta)
      return
    }
    if (control.kind === 'photo-cancel' && active?.meta.id === control.id) dropActive()
    return
  }

  const wire = decodePhotoFrame(frame)
  if (!wire || wire.kind !== 'chunk') return
  const transfer = active
  if (!transfer || transfer.meta.id !== wire.chunk.transferId) return
  if (!transfer.assembler.addChunk(wire.chunk.seq, wire.chunk.payload)) return

  armIdle(transfer)
  if (transfer.assembler.complete()) void finalize(transfer)
}

/** 只有显示端调用；重复调用是幂等的。 */
export function startPhotoInbox(): () => void {
  if (!unsubscribe) unsubscribe = subscribePhotoFrame(handleFrame)
  return stopPhotoInbox
}

export function stopPhotoInbox(): void {
  unsubscribe?.()
  unsubscribe = null
  dropActive()
}
