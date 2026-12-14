import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const noteManifest = defineWidget({
  id: 'note',
  version: 2,
  title: '一句话',
  category: 'text',
  roles: ['header', 'main', 'aside', 'ticker', 'footer'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      text: z.string().trim().min(1).max(120).default('说一句话，生成今天的屏'),
    })
    .strict(),
  defaults: { text: '说一句话，生成今天的屏' },
  data: ['static'],
  actions: [],
  ai: {
    when: '用户需要一句话、提示语或氛围文案',
    examples: ['写一句晚安', '今天也要好好吃饭'],
    propsHint: 'text:1–60 字（main）；其他位置 1–24 字',
  },
  perf: { cost: 1, timers: 'none' },
  empty: '还没有内容',
  status: 'stable',
  since: '2.0',
  limits: { prop: 'text', max: 60, byRole: { header: 24, ticker: 24, footer: 24 } },
})
