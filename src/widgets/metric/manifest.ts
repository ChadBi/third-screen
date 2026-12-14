import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const metricManifest = defineWidget({
  id: 'metric',
  version: 2,
  title: '指标',
  category: 'data',
  roles: ['main', 'aside', 'header', 'footer'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      label: z.string().trim().min(1).max(12),
      value: z.union([z.number(), z.string().trim().min(1).max(12)]),
      unit: z.string().trim().max(6).optional(),
    })
    .strict(),
  defaults: {},
  data: ['metric'],
  actions: [],
  ai: {
    when: '用户需要一个可读的单值（专注分钟、步数、温度）',
    examples: ['显示今天专注了多久', '记一下体重'],
    propsHint: "label:1–12 字; value:数字或 ≤12 字文本; unit?:≤6 字",
    avoid: ['没有数据源时显示空态，不要编造数值'],
  },
  perf: { cost: 1, timers: 'none' },
  empty: '暂无数据',
  status: 'stable',
  since: '2.0',
})
