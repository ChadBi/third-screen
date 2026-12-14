import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const imageManifest = defineWidget({
  id: 'image',
  version: 2,
  title: '图片',
  category: 'media',
  roles: ['main', 'aside'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      src: z.string().regex(/^https:\/\/\S+$/i, 'src 必须是 https 图片地址').max(500),
      caption: z.string().trim().max(24).optional(),
    })
    .strict(),
  defaults: {},
  data: ['asset'],
  actions: [],
  ai: {
    when: '用户明确提供了真实图片地址',
    examples: ['把这张合照放上去'],
    propsHint: "src:'https://…'; caption?:≤24 字",
    avoid: ['没有真实图片时不要生成 image'],
  },
  perf: { cost: 3, timers: 'none', images: true },
  empty: '还没有图片',
  status: 'stable',
  since: '2.0',
})
