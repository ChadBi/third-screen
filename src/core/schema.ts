import { z } from 'zod'
import { SLOTS } from './model'
import type { ScreenSpec, Slot, SpaceEvent } from './model'
import { contrastRatio } from './theme/contrast'
import { themeById } from './theme/themes'
import { textLimitFor } from './widgets/manifest'
import { manifestById } from './widgets/manifests'

/**
 * v1 ScreenSpec 校验：保留给旧快照、事件与 Worker 过渡期使用。
 * 组件 props 不再写逐组件 if，而是完全委托给 manifest 注册表；
 * 新文档请用 `core/spec` 的 `validateDoc`。
 */

/** 每个槽位的组件数量上限，见 docs/DESIGN.md 第 3.2 节 */
export const SLOT_LIMITS: Record<Slot, number> = {
  header: 2,
  main: 2,
  ticker: 5,
  footer: 3,
}

const widgetSchema = z
  .object({
    id: z.string().min(1),
    type: z
      .string()
      .min(1)
      .max(40)
      .refine((id) => manifestById(id) !== null, '未知组件类型'),
    slot: z.enum(SLOTS),
    props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    visibility: z.enum(['space', 'present', 'private']),
  })
  .superRefine((widget, ctx) => {
    const manifest = manifestById(widget.type)
    if (!manifest) return

    const parsed = manifest.props.safeParse(widget.props)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: 'custom', message: issue.message, path: ['props', ...issue.path] })
      }
    }

    if (!manifest.limits) return

    const limit = textLimitFor(manifest, widget.slot)
    const value = widget.props[manifest.limits.prop]
    if (limit && typeof value === 'string' && value.length > limit) {
      ctx.addIssue({
        code: 'custom',
        message: `${widget.type}.${manifest.limits.prop} 在 ${widget.slot} 最多 ${limit} 字`,
        path: ['props', manifest.limits.prop],
      })
    }
  })

const slotsSchema = z.object({
  header: z.array(widgetSchema),
  main: z.array(widgetSchema),
  ticker: z.array(widgetSchema),
  footer: z.array(widgetSchema),
})

const themeSchema = z.object({
  mode: z
    .string()
    .min(1)
    .max(40)
    .refine((id) => themeById(id) !== null, '未知主题'),
  accent: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'accent 必须是 6 位十六进制颜色')
    .optional(),
  fontScale: z.number().min(0.8).max(2),
  density: z.enum(['low', 'normal']),
})

export const screenSpecSchema = z
  .object({
    version: z.literal('1.0'),
    meta: z.object({
      title: z.string().min(1).max(24),
      tone: z.enum(['calm', 'bright', 'warm']),
      refresh: z.number().int().min(10).max(3600),
    }),
    theme: themeSchema,
    slots: slotsSchema,
  })
  .superRefine((spec, ctx) => {
    for (const slot of SLOTS) {
      const widgets = spec.slots[slot]

      if (widgets.length > SLOT_LIMITS[slot]) {
        ctx.addIssue({
          code: 'custom',
          message: `${slot} 槽最多允许 ${SLOT_LIMITS[slot]} 个组件`,
          path: ['slots', slot],
        })
      }

      widgets.forEach((widget, index) => {
        if (widget.slot !== slot) {
          ctx.addIssue({
            code: 'custom',
            message: `组件槽位 ${widget.slot} 与所在槽 ${slot} 不一致`,
            path: ['slots', slot, index, 'slot'],
          })
        }
      })
    }
  })

/** 解析并做结构之外的可用性校验；失败会抛错，调用方必须回退。 */
export function validateScreenSpec(input: unknown): ScreenSpec {
  const spec = screenSpecSchema.parse(input)
  const theme = themeById(spec.theme.mode)
  const accent = spec.theme.accent

  if (theme && accent && contrastRatio(accent, theme.tokens.bg) < 4.5) {
    throw new Error('强调色与背景对比度不足（最低 4.5:1）')
  }

  return spec
}

export type ValidationResult =
  | { ok: true; spec: ScreenSpec }
  | { ok: false; error: string }

export function safeValidateScreenSpec(input: unknown): ValidationResult {
  try {
    return { ok: true, spec: validateScreenSpec(input) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Schema 校验失败' }
  }
}

const eventBase = {
  id: z.string().min(1).max(80),
  authorId: z.string().min(1).max(80),
  createdAt: z.number().int().nonnegative(),
  priority: z.enum(['urgent', 'normal', 'ambient']),
  visibility: z.enum(['space', 'present', 'private']),
}

/** 客户端事件必须先在 Worker 侧校验，非法事件不得进入房间状态。 */
export const spaceEventSchema = z.discriminatedUnion('type', [
  z.object({
    ...eventBase,
    type: z.literal('message'),
    payload: z.object({
      text: z.string().trim().min(1).max(200),
      wake: z.boolean().optional(),
    }),
  }),
  z.object({
    ...eventBase,
    type: z.literal('presence'),
    payload: z.object({
      memberId: z.string().min(1).max(80),
      presence: z.enum(['here', 'away', 'sleeping']),
      eta: z.number().int().nonnegative().optional(),
    }),
  }),
  z.object({
    ...eventBase,
    type: z.literal('member'),
    payload: z.object({
      memberId: z.string().min(1).max(80),
      action: z.literal('remove'),
    }),
  }),
  z.object({
    ...eventBase,
    type: z.literal('rules'),
    payload: z.object({
      rules: z.object({
        quietStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '安静开始时间格式应为 HH:mm'),
        quietEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '安静结束时间格式应为 HH:mm'),
        mainHoldMs: z.number().int().min(10_000).max(300_000),
        tickerIntervalMs: z.number().int().min(5_000).max(120_000),
      }),
    }),
  }),
  z.object({
    ...eventBase,
    type: z.literal('mode'),
    payload: z.object({
      spec: screenSpecSchema,
      title: z.string().trim().min(1).max(24).optional(),
      prompt: z.string().trim().max(200).optional(),
      source: z.enum(['ai', 'manual']),
    }),
  }),
  z.object({
    ...eventBase,
    type: z.literal('vote'),
    payload: z.object({
      pollId: z.string().min(1).max(40),
      choice: z.string().trim().min(1).max(20),
    }),
  }),
  z.object({
    ...eventBase,
    type: z.literal('reset'),
    payload: z.object({
      spec: screenSpecSchema,
    }),
  }),
])

export function safeValidateSpaceEvent(input: unknown): input is SpaceEvent {
  return spaceEventSchema.safeParse(input).success
}
