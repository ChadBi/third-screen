import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const clockManifest = defineWidget({
  id: 'clock',
  version: 2,
  title: '时钟',
  category: 'time',
  roles: ['header', 'main', 'aside', 'ticker', 'footer'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      format: z.enum(['HH:mm', 'HH:mm:ss']).default('HH:mm'),
      showDate: z.boolean().default(false),
    })
    .strict(),
  defaults: { format: 'HH:mm', showDate: false },
  data: ['clock'],
  actions: [],
  ai: {
    when: '用户需要看当前时间或日期',
    examples: ['现在几点', '做一个大时钟', '显示日期和时间'],
    propsHint: "format:'HH:mm'|'HH:mm:ss'; showDate:boolean（可选）",
  },
  perf: { cost: 1, timers: 'minute' },
  empty: '--:--',
  status: 'stable',
  since: '2.0',
})
