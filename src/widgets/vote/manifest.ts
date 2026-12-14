import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const voteManifest = defineWidget({
  id: 'vote',
  version: 2,
  title: '投票',
  category: 'people',
  roles: ['main', 'aside'],
  sizes: ['md', 'lg', 'hero'],
  props: z
    .object({
      question: z.string().trim().min(1).max(40),
      options: z
        .string()
        .refine((value) => {
          const choices = value
            .split(/\r?\n|\|/)
            .map((choice) => choice.trim())
            .filter(Boolean)
          return (
            choices.length >= 2 && choices.length <= 4 && choices.every((choice) => choice.length <= 16)
          )
        }, 'options 需要 2–4 个选项、每个不超过 16 字'),
    })
    .strict(),
  defaults: {},
  data: ['poll'],
  actions: [],
  ai: {
    when: '用户需要让大家选一个选项',
    examples: ['晚饭吃什么，投个票', '周末去哪'],
    propsHint: "question:1–40 字; options:'选项1\\n选项2'（2–4 项，每项 ≤16 字）",
  },
  perf: { cost: 1, timers: 'none' },
  empty: '选项待设置',
  status: 'stable',
  since: '2.0',
})
