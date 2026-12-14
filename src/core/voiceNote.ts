import type { PerfTier } from './spec/types'

/**
 * 语音便签（D043）：音频 blob 只存本机 IndexedDB，永不同步、永不导出。
 * 组件只处理元数据与播放；权限只在用户点击时申请（D044）。
 */
export const VOICE_MAX_BYTES = 512 * 1024
export const VOICE_MAX_DURATION_SEC = 60
export const VOICE_DEFAULT_DURATION_SEC = 30

/** 优先 opus；Safari 系只支持 mp4 时降级。 */
export const VOICE_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
] as const

export interface VoiceNoteRecord {
  id: string
  noteId: string
  blob: Blob
  mime: string
  durationMs: number
  bytes: number
  createdAt: number
  updatedAt: number
}

export interface VoiceNoteView {
  showWaveform: boolean
  canPlay: boolean
  durationLabel: string
}

export function pickVoiceMime(supported: readonly string[]): string | null {
  for (const mime of VOICE_MIME_CANDIDATES) {
    if (supported.includes(mime)) return mime
  }
  return supported.find((mime) => mime.startsWith('audio/')) ?? null
}

/** 0:30 / 1:00，超过上限按上限显示，不出现负值。 */
export function voiceDurationLabel(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function clampVoiceDuration(ms: number, maxSec: number = VOICE_MAX_DURATION_SEC): number {
  const max = Math.min(VOICE_MAX_DURATION_SEC, Math.max(5, Math.round(maxSec))) * 1000
  if (!Number.isFinite(ms)) return 0
  return Math.min(max, Math.max(0, Math.round(ms)))
}

/** 到时长或体积上限就停止，避免旧机把整段音频读进内存。 */
export function shouldStopRecording(
  elapsedMs: number,
  bytes: number,
  maxSec: number,
): boolean {
  return clampVoiceDuration(elapsedMs, maxSec) >= Math.min(maxSec, VOICE_MAX_DURATION_SEC) * 1000 ||
    bytes >= VOICE_MAX_BYTES
}

export function voiceNoteView(
  record: Pick<VoiceNoteRecord, 'durationMs' | 'bytes'> | null,
  showWaveform: boolean,
  perfTier: PerfTier,
): VoiceNoteView {
  return {
    showWaveform: showWaveform && perfTier !== 'low',
    canPlay: Boolean(record && record.bytes > 0),
    durationLabel: voiceDurationLabel(record?.durationMs ?? 0),
  }
}

export function isVoiceTooLarge(bytes: number): boolean {
  return bytes > VOICE_MAX_BYTES
}
