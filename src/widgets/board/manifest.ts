import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const boardManifest = defineWidget({
  id: 'board',
  version: 1,
  title: '信息板',
  category: 'text',
  roles: ['main', 'aside', 'ticker', 'footer'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      source: z.enum(['static', 'feed']).default('static'),
      text: z.string().max(60).default(''),
      title: z.string().max(12).default(''),
      maxItems: z.number().int().min(1).max(5).default(1),
      rotateSec: z.number().int().min(5).max(3600).default(20),
      order: z.enum(['score', 'latest']).default('score'),
      showMeta: z.boolean().default(false),
      emptyText: z.string().max(24).default('还没有新消息'),
    })
    .strict(),
  defaults: {
    source: 'static',
    text: '',
    title: '',
    maxItems: 1,
    rotateSec: 20,
    order: 'score',
    showMeta: false,
    emptyText: '还没有新消息',
  },
  data: ['static', 'feed'],
  actions: [],
  ai: {
    when: '用户需要公告、留言、一句话提示或门口欢迎语',
    examples: ['把明天停水的通知放上去，大字', '显示最近留言', '门口写一句欢迎回家'],
    propsHint:
      "source:'static'|'feed'；text:≤60 字（ticker 24 字）；title?:≤12 字；maxItems:1–5；rotateSec:5–3600；order:'score'|'latest'；showMeta:boolean；emptyText?:≤24 字",
    avoid: ['private 留言不进屏端，只能留在控制端', '不生成富文本、图片或评论'],
  },
  perf: { cost: 1, timers: 'custom' },
  empty: '还没有新消息',
  status: 'stable',
  since: '2.0',
  limits: { prop: 'text', max: 60, byRole: { ticker: 24, footer: 24 } },
})

export type BoardConfig = z.infer<typeof boardManifest.props>
