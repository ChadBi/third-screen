import { useCallback, useEffect, useRef, useState } from 'react'
import {
  VOICE_MAX_BYTES,
  clampVoiceDuration,
  pickVoiceMime,
  shouldStopRecording,
} from '../../core/voiceNote'
import type { VoiceNoteRecord } from '../../core/voiceNote'
import { ensureMicPermission } from '../../platform/native'
import { idbDelete, idbGet, idbPut, isMemoryMode, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'

/**
 * 音频 blob 只存本机 IndexedDB（D043）：不同步、不导出、不进 AI 上下文。
 * 另一台设备读不到同一条记录，组件自然显示空态。
 */
export async function loadVoiceNote(noteId: string): Promise<VoiceNoteRecord | null> {
  return idbGet<VoiceNoteRecord>('voiceNotes', noteId)
}

export async function saveVoiceNote(
  noteId: string,
  blob: Blob,
  durationMs: number,
  mime: string,
): Promise<VoiceNoteRecord | null> {
  if (blob.size === 0 || blob.size > VOICE_MAX_BYTES) return null
  const now = Date.now()
  const record: VoiceNoteRecord = {
    id: noteId,
    noteId,
    blob,
    mime,
    durationMs: clampVoiceDuration(durationMs),
    bytes: blob.size,
    createdAt: now,
    updatedAt: now,
  }
  await idbPut('voiceNotes', record)
  notifyStore('voiceNotes')
  return record
}

export async function deleteVoiceNote(noteId: string): Promise<void> {
  await idbDelete('voiceNotes', noteId)
  notifyStore('voiceNotes')
}

export interface VoiceNoteState {
  record: VoiceNoteRecord | null
  status: DataStatus
  persistent: boolean
}

export function useVoiceNote(noteId: string): VoiceNoteState {
  const [record, setRecord] = useState<VoiceNoteRecord | null>(null)
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      setRecord(await loadVoiceNote(noteId))
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [noteId])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('voiceNotes', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  return { record, status, persistent: !isMemoryMode() }
}

/** 只在 renderer / 控制端使用：成对创建与 revoke object URL。 */
export function useVoiceUrl(record: VoiceNoteRecord | null): string {
  const [url, setUrl] = useState('')

  useEffect(() => {
    if (!record) {
      setUrl('')
      return
    }
    const next = URL.createObjectURL(record.blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [record])

  return url
}

export type RecorderStatus = 'idle' | 'recording' | 'denied' | 'blocked' | 'unsupported' | 'error'

export interface VoiceRecorder {
  status: RecorderStatus
  elapsedMs: number
  start: () => Promise<void>
  stop: () => void
}

/**
 * 录音器：只在用户点击时申请麦克风，停止后立刻释放音轨；
 * 切后台/页面隐藏/到上限都自动停止并保存已录部分。
 */
export function useVoiceRecorder(noteId: string, maxDurationSec: number): VoiceRecorder {
  const [status, setStatus] = useState<RecorderStatus>('idle')
  const [elapsedMs, setElapsedMs] = useState(0)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAtRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const mimeRef = useRef('')

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const release = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    recorderRef.current = null
    chunksRef.current = []
  }, [])

  const stop = useCallback(() => {
    clearTimer()
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
  }, [clearTimer])

  const start = useCallback(async () => {
    if (recorderRef.current) return
    if (
      typeof navigator === 'undefined' ||
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setStatus('unsupported')
      return
    }

    try {
      // App 内先过 Android 运行时权限；浏览器直接返回 granted，行为不变
      const permission = await ensureMicPermission()
      if (permission !== 'granted') {
        setStatus(permission)
        return
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mime = pickVoiceMime(
        typeof MediaRecorder.isTypeSupported === 'function'
          ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].filter(
              (item) => MediaRecorder.isTypeSupported(item),
            )
          : [],
      )
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      mimeRef.current = mime ?? recorder.mimeType ?? 'audio/webm'
      chunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        clearTimer()
        const chunks = chunksRef.current
        const duration = Date.now() - startedAtRef.current
        const mimeType = mimeRef.current
        release()
        setStatus('idle')
        if (chunks.length === 0) return
        const blob = new Blob(chunks, { type: mimeType })
        void saveVoiceNote(noteId, blob, duration, mimeType)
      }
      recorderRef.current = recorder
      startedAtRef.current = Date.now()
      setElapsedMs(0)
      setStatus('recording')
      recorder.start(250)

      timerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startedAtRef.current
        const bytes = chunksRef.current.reduce((sum, chunk) => sum + chunk.size, 0)
        setElapsedMs(elapsed)
        if (shouldStopRecording(elapsed, bytes, maxDurationSec)) stop()
      }, 250)
    } catch {
      release()
      setStatus('denied')
    }
  }, [clearTimer, maxDurationSec, noteId, release, stop])

  useEffect(() => {
    const handleHide = () => {
      if (document.visibilityState === 'hidden' && recorderRef.current) stop()
    }
    const handlePageHide = () => {
      if (recorderRef.current) stop()
    }
    window.addEventListener('pagehide', handlePageHide)
    document.addEventListener('visibilitychange', handleHide)
    return () => {
      window.removeEventListener('pagehide', handlePageHide)
      document.removeEventListener('visibilitychange', handleHide)
      clearTimer()
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      } else {
        release()
      }
    }
  }, [clearTimer, release, stop])

  return { status, elapsedMs, start, stop }
}
