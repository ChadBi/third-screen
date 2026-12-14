import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const timerManifest = defineWidget({
  id: 'timer',
  version: 1,
  title: '计时器',
  category: 'action',
  roles: ['main'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      mode: z.enum(['countdown', 'pomodoro']).default('countdown'),
      durationSec: z.number().int().min(60).max(86_400).default(1500),
      focusSec: z.number().int().min(60).max(7200).default(1500),
      breakSec: z.number().int().min(60).max(1800).default(300),
      longBreakSec: z.number().int().min(60).max(3600).default(900),
      rounds: z.number().int().min(1).max(12).default(4),
      autoNext: z.boolean().default(false),
      showProgress: z.boolean().default(true),
      label: z.string().max(12).default(''),
      idleText: z.string().max(16).default('点一下开始'),
    })
    .strict(),
  defaults: {
    mode: 'countdown',
    durationSec: 1500,
    focusSec: 1500,
    breakSec: 300,
    longBreakSec: 900,
    rounds: 4,
    autoNext: false,
    showProgress: true,
    label: '',
    idleText: '点一下开始',
  },
  data: ['timer'],
  actions: ['timer-toggle', 'timer-reset'],
  ai: {
    when: '用户想要专注倒计时、番茄钟或厨房计时，且只改配置不代用户启动',
    examples: ['放一个 25 分钟番茄钟', '做一个煮蛋倒计时', '主区大字计时器'],
    propsHint:
      "mode:'countdown'|'pomodoro'；durationSec:60–86400；focusSec:60–7200；breakSec:60–1800；longBreakSec:60–3600；rounds:1–12；autoNext:boolean；showProgress:boolean；label:≤12 字；idleText:≤16 字",
    avoid: ['不生成开始/结束时间事实，也不代用户启动计时', '不做声音、通知或远程启动'],
  },
  perf: { cost: 1, timers: 'second' },
  empty: '点一下开始',
  status: 'beta',
  since: '2.1',
})

export type TimerProps = z.infer<typeof timerManifest.props>
