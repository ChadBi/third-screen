import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const clockManifest = defineWidget({
  id: 'clock',
  version: 2,
  title: '时钟',
  category: 'time',
  // 平台没有 `block` 角色；保留 aside/ticker 以兼容 split/classic 预设。
  roles: ['header', 'main', 'aside', 'ticker', 'footer'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      format: z.enum(['auto', 'HH:mm', 'HH:mm:ss']).default('auto'),
      showDate: z.boolean().default(false),
      dateFormat: z.enum(['auto', 'M月D日', 'MM-DD', 'YYYY-MM-DD', 'none']).default('auto'),
      showWeekday: z.boolean().default(false),
      hour12: z.boolean().default(false),
      timeZone: z.string().trim().max(40).optional(),
      label: z.string().max(12).default(''),
      emphasize: z.enum(['time', 'date']).default('time'),
    })
    .strict(),
  defaults: {
    format: 'auto',
    showDate: false,
    dateFormat: 'auto',
    showWeekday: false,
    hour12: false,
    label: '',
    emphasize: 'time',
  },
  data: ['clock'],
  actions: [],
  ai: {
    when: '用户需要看当前时间、日期或做一个大时钟',
    examples: ['现在几点', '做一个大时钟', '显示日期和星期', '右上角放个时间'],
    propsHint:
      "format:'auto'|'HH:mm'|'HH:mm:ss'；showDate:boolean；dateFormat:'auto'|'M月D日'|'MM-DD'|'YYYY-MM-DD'|'none'；showWeekday:boolean；hour12:boolean；timeZone?:IANA；label?:≤12 字；emphasize:'time'|'date'",
    avoid: ['秒表、计时器、番茄钟属 M2 timer，不要用 clock 冒充', '不生成天气或农历'],
  },
  perf: { cost: 1, timers: 'minute' },
  empty: '--:--',
  status: 'stable',
  since: '2.0',
})

export type ClockConfig = z.infer<typeof clockManifest.props>
