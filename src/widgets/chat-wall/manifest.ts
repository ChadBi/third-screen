import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const chatWallManifest = defineWidget({
  id: 'chat-wall',
  version: 1,
  title: '聊天墙',
  category: 'people',
  roles: ['main', 'aside'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      maxMessages: z.number().int().min(5).max(50).default(12),
      filter: z.enum(['all', 'today']).default('all'),
      showAvatar: z.boolean().default(true),
      showTime: z.boolean().default(true),
      groupByDay: z.boolean().default(false),
      autoScroll: z.boolean().default(true),
      emptyText: z.string().max(24).default('还没有人说话'),
    })
    .strict(),
  defaults: {
    maxMessages: 12,
    filter: 'all',
    showAvatar: true,
    showTime: true,
    groupByDay: false,
    autoScroll: true,
    emptyText: '还没有人说话',
  },
  data: ['feed'],
  actions: [],
  ai: {
    when: '用户想按时间看最近的公共留言、家人留言或宿舍聊天记录',
    examples: ['把最近留言做成聊天墙', '玄关显示家人留言', '按时间看宿舍消息'],
    propsHint:
      "maxMessages:5–50；filter:'all'|'today'；showAvatar:boolean；showTime:boolean；groupByDay:boolean；autoScroll:boolean；emptyText:≤24 字",
    avoid: [
      '不生成聊天内容或成员身份，只展示现有 feed',
      'private 留言永不进入聊天墙；不提供输入框与已读回执',
    ],
  },
  perf: { cost: 2, timers: 'none' },
  empty: '还没有人说话',
  status: 'beta',
  since: '2.2',
})

export type ChatWallProps = z.infer<typeof chatWallManifest.props>
