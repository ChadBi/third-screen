import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const countdownManifest = defineWidget({
  id: 'countdown',
  version: 2,
  title: '倒计时',
  category: 'time',
  roles: ['header', 'main', 'aside', 'footer'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      label: z.string().trim().min(1).max(20),
      target: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'target 必须是 YYYY-MM-DD'),
      style: z.enum(['big', 'normal']).default('normal'),
    })
    .strict(),
  defaults: { style: 'normal' },
  data: ['clock'],
  actions: [],
  ai: {
    when: '用户需要距离某个日期的天数',
    examples: ['距考研还有多少天', '倒计时到元旦'],
    propsHint: "label:1–20 字; target:'YYYY-MM-DD'; style?'big'|'normal'",
  },
  perf: { cost: 1, timers: 'minute' },
  empty: '日期待设置',
  status: 'stable',
  since: '2.0',
})
