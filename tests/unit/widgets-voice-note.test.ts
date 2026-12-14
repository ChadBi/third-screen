import { describe, expect, it } from 'vitest'
import { dataSourceById } from '../../src/core/data/sources'
import {
  VOICE_MAX_BYTES,
  VOICE_MIME_CANDIDATES,
  clampVoiceDuration,
  isVoiceTooLarge,
  pickVoiceMime,
  shouldStopRecording,
  voiceDurationLabel,
  voiceNoteView,
} from '../../src/core/voiceNote'
import { voiceNoteManifest } from '../../src/widgets/voice-note/manifest'

describe('voice-note 配置与注册', () => {
  it('默认值、时长与文本边界符合规格', () => {
    const parsed = voiceNoteManifest.props.parse({})
    expect(parsed).toMatchObject({
      noteId: 'default',
      maxDurationSec: 30,
      showWaveform: true,
      allowDisplayPlay: true,
    })
    expect(voiceNoteManifest.props.safeParse({ maxDurationSec: 4 }).success).toBe(false)
    expect(voiceNoteManifest.props.safeParse({ maxDurationSec: 61 }).success).toBe(false)
    expect(voiceNoteManifest.props.safeParse({ label: 'x'.repeat(13) }).success).toBe(false)
    expect(voiceNoteManifest.props.safeParse({ src: 'audio/mp3' }).success).toBe(false)
  })

  it('数据源为 local 且需要存储与麦克风，不同步不导出', () => {
    expect(voiceNoteManifest.data).toEqual(['voice'])
    expect(dataSourceById('voice')).toMatchObject({
      privacy: 'local',
      requires: ['storage', 'microphone'],
    })
    expect(voiceNoteManifest.actions).toEqual(['play-voice'])
    expect(voiceNoteManifest.perf).toEqual({ cost: 2, timers: 'none' })
  })
})

describe('voice-note 编码与时长', () => {
  it('优先 opus，支持 mp4 时降级，没有任何音频编码时返回 null', () => {
    expect(pickVoiceMime([...VOICE_MIME_CANDIDATES])).toBe('audio/webm;codecs=opus')
    expect(pickVoiceMime(['audio/mp4'])).toBe('audio/mp4')
    expect(pickVoiceMime(['audio/x-custom'])).toBe('audio/x-custom')
    expect(pickVoiceMime(['video/webm'])).toBeNull()
  })

  it('时长格式与上限收敛，不出现负数', () => {
    expect(voiceDurationLabel(0)).toBe('0:00')
    expect(voiceDurationLabel(30_000)).toBe('0:30')
    expect(voiceDurationLabel(60_000)).toBe('1:00')
    expect(voiceDurationLabel(-100)).toBe('0:00')
    expect(clampVoiceDuration(99_000, 30)).toBe(30_000)
    expect(clampVoiceDuration(1_000, 5)).toBe(1_000)
  })

  it('到时长或 512 KB 就停止录音', () => {
    expect(shouldStopRecording(29_000, 10_000, 30)).toBe(false)
    expect(shouldStopRecording(30_000, 10_000, 30)).toBe(true)
    expect(shouldStopRecording(1_000, VOICE_MAX_BYTES, 30)).toBe(true)
    expect(isVoiceTooLarge(VOICE_MAX_BYTES + 1)).toBe(true)
  })

  it('低配关闭波形但保留播放与时长', () => {
    const record = { durationMs: 12_000, bytes: 1_000 }
    expect(voiceNoteView(record, true, 'low')).toMatchObject({
      showWaveform: false,
      canPlay: true,
      durationLabel: '0:12',
    })
    expect(voiceNoteView(record, true, 'high').showWaveform).toBe(true)
    expect(voiceNoteView(null, true, 'high').canPlay).toBe(false)
  })

  it('用户关闭波形时高配也不画波形', () => {
    const record = { durationMs: 1_000, bytes: 10 }
    expect(voiceNoteView(record, false, 'high').showWaveform).toBe(false)
  })

  it('时长上限不超过 60 秒', () => {
    expect(clampVoiceDuration(90_000, 90)).toBe(60_000)
    expect(shouldStopRecording(60_000, 0, 90)).toBe(true)
  })

  it('空 blob 或 512 KB 以上不进入播放态', () => {
    expect(voiceNoteView({ durationMs: 0, bytes: 0 }, true, 'high').canPlay).toBe(false)
    expect(isVoiceTooLarge(VOICE_MAX_BYTES)).toBe(false)
  })
})
