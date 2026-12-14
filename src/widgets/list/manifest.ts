import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

const itemsSchema = z
  .string()
  .refine((value) => {
    const lines = value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    return lines.length >= 1 && lines.length <= 6 && lines.every((line) => line.length <= 24)
  }, 'items 需要 1–6 条、每条不超过 24 字，用换行分隔')

export const listManifest = defineWidget({
  id: 'list',
  version: 2,
  title: '清单',
  category: 'text',
  roles: ['main', 'aside', 'ticker', 'footer'],
  sizes: ['sm', 'md', 'lg'],
  props: z
    .object({
      title: z.string().trim().max(16).optional(),
      items: itemsSchema,
    })
    .strict(),
  defaults: { title: '' },
  data: ['static'],
  actions: [],
  ai: {
    when: '用户需要一组固定条目（值日、购物、菜单）',
    examples: ['本周值日表', '列一下要买的东西'],
    propsHint: "title?:≤16 字; items:'条目1\\n条目2'（1–6 条，每条 ≤24 字）",
  },
  perf: { cost: 1, timers: 'none' },
  empty: '还没有条目',
  status: 'stable',
  since: '2.0',
})
