import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const drawingManifest = defineWidget({
  id: 'drawing',
  version: 1,
  title: '画板',
  category: 'media',
  roles: ['main'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      drawingId: z
        .string()
        .regex(/^[a-z0-9_-]{1,32}$/, 'drawingId 只能用小写字母、数字、- 与 _')
        .default('default'),
      strokeWidth: z.number().int().min(2).max(12).default(4),
      color: z.enum(['accent', 'text', 'muted']).default('accent'),
      background: z.enum(['surface', 'bg']).default('surface'),
      allowClearOnDisplay: z.boolean().default(false),
      emptyText: z.string().max(24).default('在控制端画点什么'),
    })
    .strict(),
  defaults: {
    drawingId: 'default',
    strokeWidth: 4,
    color: 'accent',
    background: 'surface',
    allowClearOnDisplay: false,
    emptyText: '在控制端画点什么',
  },
  data: ['drawing'],
  actions: [],
  ai: {
    when: '用户想要一块可以手写、涂鸦或画示意图的留言板',
    examples: ['放一块画板', '玄关留个可以写字的地方', '做一块草图画板'],
    propsHint:
      "drawingId:'default'；strokeWidth:2–12；color:'accent'|'text'|'muted'；background:'surface'|'bg'；allowClearOnDisplay:boolean；emptyText:≤24 字",
    avoid: ['不生成笔迹内容；AI 不读取画布', '不提供图片垫图、图层与多人实时同画'],
  },
  perf: { cost: 2, timers: 'none', images: false },
  empty: '在控制端画点什么',
  status: 'beta',
  since: '2.2',
})

export type DrawingProps = z.infer<typeof drawingManifest.props>
