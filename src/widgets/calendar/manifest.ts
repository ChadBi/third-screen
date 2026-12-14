import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const calendarManifest = defineWidget({
  id: 'calendar',
  version: 1,
  title: '日历',
  category: 'data',
  roles: ['main', 'aside'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      source: z.enum(['events', 'none']).default('events'),
      month: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month 必须是 YYYY-MM')
        .optional(),
      firstDayOfWeek: z.union([z.literal(0), z.literal(1)]).default(1),
      showAdjacentDays: z.boolean().default(true),
      showWeekNumbers: z.boolean().default(false),
      showEventDots: z.boolean().default(true),
      maxDotsPerDay: z.number().int().min(1).max(3).default(2),
      highlightToday: z.boolean().default(true),
      allowPaging: z.boolean().default(false),
      weekdayFormat: z.enum(['short', 'none']).default('short'),
    })
    .strict(),
  defaults: {
    source: 'events',
    firstDayOfWeek: 1,
    showAdjacentDays: true,
    showWeekNumbers: false,
    showEventDots: true,
    maxDotsPerDay: 2,
    highlightToday: true,
    allowPaging: false,
    weekdayFormat: 'short',
  },
  data: ['calendar'],
  actions: ['page-month'],
  ai: {
    when: '用户需要月历、今天高亮或标记考试/交作业日期',
    examples: ['显示这个月的日历', '把考试日期标出来', '玄关放个月历'],
    propsHint:
      "source:'events'|'none'；month?:'YYYY-MM'；firstDayOfWeek:0|1；showAdjacentDays:boolean；showWeekNumbers:boolean；showEventDots:boolean；maxDotsPerDay:1–3；highlightToday:boolean；allowPaging:boolean；weekdayFormat:'short'|'none'",
    avoid: ['不编造事件；AI 只能创建空月历', '周视图/时间轴属 M2 agenda'],
  },
  perf: { cost: 1, timers: 'none' },
  empty: '本月没有标记',
  status: 'stable',
  since: '2.0',
})

export type CalendarConfig = z.infer<typeof calendarManifest.props>
