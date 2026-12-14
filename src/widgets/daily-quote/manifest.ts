import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const dailyQuoteManifest = defineWidget({
  id: 'daily-quote',
  version: 1,
  title: '每日一句',
  category: 'text',
  roles: ['main', 'aside', 'ticker', 'footer'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      libraryId: z
        .string()
        .regex(/^[a-z0-9_-]{1,32}$/, 'libraryId 只能是小写 id')
        .default('default'),
      mode: z.enum(['daily', 'fixed']).default('daily'),
      text: z.string().max(60).default(''),
      showAuthor: z.boolean().default(true),
      showDate: z.boolean().default(false),
      emptyText: z.string().max(24).default('今天还没有句子'),
    })
    .strict(),
  defaults: {
    libraryId: 'default',
    mode: 'daily',
    text: '',
    showAuthor: true,
    showDate: false,
    emptyText: '今天还没有句子',
  },
  data: ['quote', 'static'],
  actions: [],
  ai: {
    when: '用户想要一块定情绪的一句话、座右铭或每日一句，内容来自本地句库',
    examples: ['玄关放每日一句', '底部来一句安静的话', '工位放一句座右铭'],
    propsHint:
      "libraryId:'default'|'calm'|'work'|'custom'；mode:'daily'|'fixed'；text:≤60 字（fixed 优先）；showAuthor:boolean；showDate:boolean；emptyText:≤24 字",
    avoid: ['不实时生成句子，也不承诺每天有新的 AI 文案', '没有本地句库时显示空态，不编造'],
  },
  perf: { cost: 1, timers: 'minute' },
  empty: '今天还没有句子',
  status: 'beta',
  since: '2.1',
})

export type DailyQuoteProps = z.infer<typeof dailyQuoteManifest.props>
