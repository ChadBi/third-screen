import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const voiceNoteManifest = defineWidget({
  id: 'voice-note',
  version: 1,
  title: '语音便签',
  category: 'media',
  roles: ['main', 'aside', 'footer'],
  sizes: ['sm', 'md', 'lg'],
  props: z
    .object({
      noteId: z
        .string()
        .regex(/^[a-z0-9_-]{1,32}$/, 'noteId 只能用小写字母、数字、- 与 _')
        .default('default'),
      maxDurationSec: z.number().int().min(5).max(60).default(30),
      showWaveform: z.boolean().default(true),
      showDuration: z.boolean().default(true),
      label: z.string().max(12).default(''),
      allowDisplayPlay: z.boolean().default(true),
      emptyText: z.string().max(24).default('还没有语音留言'),
    })
    .strict(),
  defaults: {
    noteId: 'default',
    maxDurationSec: 30,
    showWaveform: true,
    showDuration: true,
    label: '',
    allowDisplayPlay: true,
    emptyText: '还没有语音留言',
  },
  data: ['voice'],
  actions: ['play-voice'],
  ai: {
    when: '用户想给家人留一句语音，或需要一块只能本机播放的语音便签',
    examples: ['放一个语音留言组件', '给妈妈留句话', '床头放语音便签'],
    propsHint:
      "noteId:'default'；maxDurationSec:5–60；showWaveform:boolean；showDuration:boolean；label:≤12 字；allowDisplayPlay:boolean；emptyText:≤24 字",
    avoid: [
      '不录音、不转写、不生成音频内容；录音必须由用户主动点击',
      '音频只存本机，不同步、不导出；另一台设备显示空态',
    ],
  },
  perf: { cost: 2, timers: 'none' },
  empty: '还没有语音留言',
  status: 'beta',
  since: '2.2',
})

export type VoiceNoteProps = z.infer<typeof voiceNoteManifest.props>
