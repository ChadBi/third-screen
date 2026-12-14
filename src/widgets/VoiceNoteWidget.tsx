import { useEffect, useRef, useState } from 'react'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { voiceNoteView } from '../core/voiceNote'
import {
  deleteVoiceNote,
  useVoiceNote,
  useVoiceRecorder,
  useVoiceUrl,
} from '../data/client/voiceNotes'
import { isNativeShell, openAppSettings } from '../platform/native'
import { voiceNoteManifest } from './voice-note/manifest'
import type { VoiceNoteProps } from './voice-note/manifest'

interface VoiceNoteWidgetProps {
  props: WidgetProps
  role: LayoutRole
  size?: SizeClass
  perfTier: PerfTier
  mode: 'display' | 'control'
  silent: boolean
}

export function VoiceNoteWidget(input: VoiceNoteWidgetProps) {
  const parsed = voiceNoteManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="语音便签配置无效" />
  return <VoiceNoteContent {...input} value={parsed.data} />
}

function VoiceNoteContent({
  value,
  perfTier,
  mode,
  silent,
}: VoiceNoteWidgetProps & { value: VoiceNoteProps }) {
  const { record, status } = useVoiceNote(value.noteId)
  const recorder = useVoiceRecorder(value.noteId, value.maxDurationSec)
  const url = useVoiceUrl(record)
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    setPlaying(false)
    setProgress(0)
  }, [record?.updatedAt])

  const view = voiceNoteView(record, value.showWaveform, perfTier)
  const canPlay = Boolean(record && url) && (mode === 'control' || value.allowDisplayPlay)
  const recording = recorder.status === 'recording'
  // App 内才有系统设置页可跳；浏览器里权限由站点设置管理
  const native = isNativeShell()
  const micBlocked = recorder.status === 'blocked'
  const micDenied = recorder.status === 'denied'

  const togglePlay = () => {
    const audio = audioRef.current
    if (!audio || !canPlay) return
    if (playing) {
      audio.pause()
      setPlaying(false)
      return
    }
    void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }

  if (status === 'loading') return <div className="h-full w-full" aria-hidden="true" />
  if (status === 'error') return <Hint text="语音暂时读不到" />

  return (
    <div className="flex h-full w-full min-w-0 flex-col justify-center gap-[0.8vh]">
      {value.label ? (
        <p
          className="truncate tracking-[0.14em] text-[var(--muted)]"
          style={{ fontSize: 'calc(2 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {value.label}
        </p>
      ) : null}

      {silent && record ? (
        <p style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}>有语音留言</p>
      ) : record && canPlay ? (
        <div className="flex min-w-0 items-center gap-[1vw]">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? '暂停语音' : '播放语音'}
            className="flex shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--bg)]"
            style={{
              width: 'calc(10 * var(--fsu))',
              height: 'calc(10 * var(--fsu))',
            }}
          >
            <svg viewBox="0 0 24 24" className="size-[42%]" fill="currentColor" aria-hidden="true">
              {playing ? (
                <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
              ) : (
                <path d="M8 5.5v13l11-6.5z" />
              )}
            </svg>
          </button>

          <div className="flex min-w-0 flex-1 flex-col gap-[0.4vh]">
            {view.showWaveform ? (
              <div
                className="flex h-[2.4vh] min-w-0 items-end gap-[0.35vw] overflow-hidden"
                aria-hidden="true"
              >
                {WAVE_BARS.map((height, index) => {
                  const reached = progress * WAVE_BARS.length >= index
                  return (
                    <span
                      key={index}
                      className="w-[2%] rounded-full"
                      style={{
                        height: `${height}%`,
                        background: reached ? 'var(--accent)' : 'var(--border)',
                      }}
                    />
                  )
                })}
              </div>
            ) : null}
            {value.showDuration ? (
              <p
                className="truncate text-[var(--muted)]"
                style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
              >
                {view.durationLabel}
              </p>
            ) : null}
          </div>

          <audio
            ref={audioRef}
            src={url}
            preload="metadata"
            onTimeUpdate={(event) => {
              const audio = event.currentTarget
              setProgress(audio.duration > 0 ? audio.currentTime / audio.duration : 0)
            }}
            onEnded={() => {
              setPlaying(false)
              setProgress(0)
            }}
            onPause={() => setPlaying(false)}
          />
        </div>
      ) : record ? (
        <div className="flex min-w-0 flex-col gap-[0.5vh]">
          <p style={{ fontSize: 'calc(2.5 * var(--fsu) * var(--font-scale, 1))' }}>
            {value.emptyText || '还没有语音留言'}
          </p>
          <p className="text-[var(--muted)]" style={{ fontSize: 'calc(1.9 * var(--fsu))' }}>
            屏端不可播放
          </p>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-[0.5vh]">
          <p style={{ fontSize: 'calc(2.5 * var(--fsu) * var(--font-scale, 1))' }}>
            {value.emptyText || '还没有语音留言'}
          </p>
          <p className="text-[var(--muted)]" style={{ fontSize: 'calc(1.9 * var(--fsu))' }}>
            {mode === 'display' ? '语音只保存在原设备' : '点下面的按钮录一条'}
          </p>
        </div>
      )}

      {mode === 'control' ? (
        <div className="flex flex-wrap items-center gap-[1vw]">
          <button
            type="button"
            onClick={() => {
              if (recording) recorder.stop()
              else void recorder.start()
            }}
            aria-pressed={recording}
            className={`flex min-h-9 items-center gap-2 rounded-full px-3 text-[var(--muted)] ${
              recording ? 'bg-[var(--danger)] text-[var(--bg)]' : 'bg-[var(--surface)]'
            }`}
            style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
          >
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full"
              style={{ background: recording ? 'var(--bg)' : 'var(--danger)' }}
            />
            {recording
              ? `停止 ${Math.ceil((value.maxDurationSec * 1000 - recorder.elapsedMs) / 1000)}s`
              : '录音'}
          </button>

          {record ? (
            <button
              type="button"
              onClick={() => void deleteVoiceNote(value.noteId)}
              className="min-h-9 rounded-full px-3 text-[var(--danger)]"
              style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
            >
              删除
            </button>
          ) : null}

          {micDenied ? (
            <span className="text-[var(--warn)]" style={{ fontSize: 'calc(1.8 * var(--fsu))' }}>
              需要麦克风权限，再点一次录音可以重新申请
            </span>
          ) : null}
          {micBlocked ? (
            <span className="text-[var(--warn)]" style={{ fontSize: 'calc(1.8 * var(--fsu))' }}>
              麦克风权限已被拒绝，请到系统设置里打开
            </span>
          ) : null}
          {native && (micDenied || micBlocked) ? (
            <button
              type="button"
              onClick={() => void openAppSettings()}
              className="min-h-9 rounded-full px-3 text-[var(--muted)] underline"
              style={{ fontSize: 'calc(1.8 * var(--fsu))' }}
            >
              去设置
            </button>
          ) : null}
          {recorder.status === 'unsupported' ? (
            <span className="text-[var(--warn)]" style={{ fontSize: 'calc(1.8 * var(--fsu))' }}>
              这台设备不支持录音
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

const WAVE_BARS = [30, 55, 80, 45, 95, 65, 35, 70, 90, 50, 75, 40, 60, 85, 45, 65]

function Hint({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
