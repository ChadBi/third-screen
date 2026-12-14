import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const agendaManifest = defineWidget({
  id: 'agenda',
  version: 1,
  title: '日程',
  category: 'data',
  roles: ['main', 'aside'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      view: z.enum(['day', 'week']).default('day'),
      /** 空字符串表示跟随今天。 */
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'date 必须是 YYYY-MM-DD')
        .or(z.literal(''))
        .default(''),
      days: z.number().int().min(1).max(7).default(3),
      range: z.enum(['auto', 'workday', 'full']).default('auto'),
      showAllDay: z.boolean().default(true),
      showNowLine: z.boolean().default(true),
      maxItems: z.number().int().min(3).max(20).default(8),
      hour12: z.boolean().default(false),
      showTimeRange: z.boolean().default(true),
      title: z.string().max(12).default(''),
      allowPaging: z.boolean().default(false),
      emptyText: z.string().max(24).default('今天没有安排'),
    })
    .strict(),
  defaults: {
    view: 'day',
    date: '',
    days: 3,
    range: 'auto',
    showAllDay: true,
    showNowLine: true,
    maxItems: 8,
    hour12: false,
    showTimeRange: true,
    title: '',
    allowPaging: false,
    emptyText: '今天没有安排',
  },
  data: ['calendar'],
  actions: ['page-day'],
  ai: {
    when: '用户想看今天或未来几天的安排、时间轴，或提醒几点做什么',
    examples: ['显示今天的日程', '把未来三天安排列出来', '玄关放一块今日日程'],
    propsHint:
      "view:'day'|'week'；date?:'YYYY-MM-DD'（空=今天）；days:1–7；range:'auto'|'workday'|'full'；showAllDay:boolean；showNowLine:boolean；maxItems:3–20；hour12:boolean；showTimeRange:boolean；title:≤12 字；allowPaging:boolean；emptyText:≤24 字",
    avoid: ['不编造日程标题或时间；没有事件就显示空日程', 'AI 只能生成配置，不能替用户创建事件'],
  },
  perf: { cost: 2, timers: 'minute' },
  empty: '今天没有安排',
  status: 'beta',
  since: '2.1',
})

export type AgendaProps = z.infer<typeof agendaManifest.props>
