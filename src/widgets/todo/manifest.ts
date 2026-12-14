import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const todoManifest = defineWidget({
  id: 'todo',
  version: 1,
  title: '待办',
  category: 'data',
  roles: ['main', 'aside'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      listId: z
        .string()
        .regex(/^[a-z0-9_-]{1,32}$/, 'listId 只能用小写字母、数字、- 与 _')
        .default('default'),
      view: z.enum(['today', 'all']).default('today'),
      groupBy: z.enum(['none', 'group']).default('none'),
      showDone: z.boolean().default(false),
      showCount: z.boolean().default(true),
      maxVisible: z.number().int().min(3).max(20).default(8),
      allowCheck: z.boolean().default(true),
      sort: z.enum(['manual', 'due', 'created']).default('manual'),
      showDue: z.boolean().default(false),
      emptyText: z.string().max(24).default('今天还没有安排'),
    })
    .strict(),
  defaults: {
    listId: 'default',
    view: 'today',
    groupBy: 'none',
    showDone: false,
    showCount: true,
    maxVisible: 8,
    allowCheck: true,
    sort: 'manual',
    showDue: false,
    emptyText: '今天还没有安排',
  },
  data: ['todo'],
  actions: ['toggle-todo'],
  ai: {
    when: '用户需要待办清单、今日任务或出门清单',
    examples: ['把今天要做的事放上去', '显示待办清单，完成的打勾', '列一下出门要带的东西'],
    propsHint:
      "listId:'default'；view:'today'|'all'；groupBy:'none'|'group'；showDone:boolean；showCount:boolean；maxVisible:3–20；allowCheck:boolean；sort:'manual'|'due'|'created'；showDue:boolean；emptyText?:≤24 字",
    avoid: ['不编造待办条目；AI 只能创建空清单', '提醒、重复任务、子任务不在 M1'],
  },
  perf: { cost: 2, timers: 'none' },
  empty: '今天还没有安排',
  status: 'stable',
  since: '2.0',
})

export type TodoConfig = z.infer<typeof todoManifest.props>
