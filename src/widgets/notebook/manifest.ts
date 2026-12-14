import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const notebookManifest = defineWidget({
  id: 'notebook',
  version: 1,
  title: '记事本',
  category: 'text',
  roles: ['main'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      notebookId: z
        .string()
        .regex(/^[a-z0-9_-]{1,32}$/, 'notebookId 只能用小写字母、数字、- 与 _')
        .default('default'),
      mode: z.enum(['page', 'flip']).default('page'),
      pageSize: z.number().int().min(200).max(2000).default(600),
      showPageIndicator: z.boolean().default(true),
      showTitle: z.boolean().default(true),
      title: z.string().max(20).default(''),
      emptyText: z.string().max(24).default('还没有内容'),
    })
    .strict(),
  defaults: {
    notebookId: 'default',
    mode: 'page',
    pageSize: 600,
    showPageIndicator: true,
    showTitle: true,
    title: '',
    emptyText: '还没有内容',
  },
  // privacy: local —— 正文只进 privateStore，不进 Transport / AI / 导出。
  data: ['notebook'],
  actions: ['flip-page'],
  ai: {
    when: '用户需要记事本、留言本或一页慢读文字',
    examples: ['放一个记事本', '显示我写的那页', '做一个留言本'],
    propsHint:
      "notebookId:'default'；mode:'page'|'flip'；pageSize:200–2000；showPageIndicator:boolean；showTitle:boolean；title?:≤20 字；emptyText?:≤24 字",
    avoid: ['不生成正文；正文只能由用户输入', '记事本不同步到其他设备'],
  },
  perf: { cost: 1, timers: 'none' },
  empty: '还没有内容',
  status: 'stable',
  since: '2.0',
})

export type NotebookConfig = z.infer<typeof notebookManifest.props>
