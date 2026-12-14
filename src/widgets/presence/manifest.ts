import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const presenceManifest = defineWidget({
  id: 'presence',
  version: 2,
  title: '谁在',
  category: 'people',
  roles: ['main', 'aside', 'footer'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      show: z.enum(['list', 'count']).default('list'),
    })
    .strict(),
  defaults: { show: 'list' },
  data: ['members'],
  actions: [],
  ai: {
    when: '用户想知道谁在空间里或还有几个人',
    examples: ['今天谁在宿舍', '显示还有几个人在'],
    propsHint: "show:'list'|'count'（默认 list）",
    avoid: ['不要编造成员姓名'],
  },
  perf: { cost: 1, timers: 'none' },
  empty: '暂无成员',
  status: 'stable',
  since: '2.0',
})
