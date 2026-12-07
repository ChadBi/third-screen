import { z } from 'zod'
import { contrastRatio } from './contrast'
import { SLOTS, THEME_MODES, WIDGET_TYPES } from './model'
import type { ScreenSpec, Slot, SpaceEvent } from './model'
import { THEME_BG } from './tokens'

/** 每个槽位的组件数量上限，见 docs/DESIGN.md 第 3.2 节 */
export const SLOT_LIMITS: Record<Slot, number> = {
  header: 2,
  main: 2,
  ticker: 5,
  footer: 3,
}

/** note 文本上限：main 槽 60 字，其余 24 字 */
export function noteTextLimit(slot: Slot): number {
  return slot === 'main' ? 60 : 24
}

type WidgetProps = Record<string, string | number | boolean>
type PropIssue = { key: string; message: string }

function textProp(props: WidgetProps, key: string): string | null {
  const value = props[key]
  return typeof value === 'string' ? value : null
}

function addPropIssue(ctx: z.core.$RefinementCtx, issue: PropIssue | null): void {
  if (!issue) return
  ctx.addIssue({ code: 'custom', message: issue.message, path: ['props', issue.key] })
}

function checkCountdown(props: WidgetProps): PropIssue | null {
  const label = textProp(props, 'label')
  if (!label || !label.trim() || label.length > 20) {
    return { key: 'label', message: 'countdown.label 需要 1–20 字' }
  }

  const target = textProp(props, 'target')
  if (!target || !/^\d{4}-\d{2}-\d{2}$/.test(target) || Number.isNaN(Date.parse(target))) {
    return { key: 'target', message: 'countdown.target 必须是 YYYY-MM-DD 日期' }
  }

  const style = props.style
  if (style !== undefined && style !== 'big' && style !== 'normal') {
    return { key: 'style', message: 'countdown.style 只允许 big 或 normal' }
  }

  return null
}

function checkList(props: WidgetProps): PropIssue | null {
  const title = props.title
  if (title !== undefined && (typeof title !== 'string' || title.length > 16)) {
    return { key: 'title', message: 'list.title 最多 16 字' }
  }

  const items = textProp(props, 'items')
  if (!items) return { key: 'items', message: 'list.items 需要换行分隔的条目' }

  const lines = items
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length === 0 || lines.length > 6) {
    return { key: 'items', message: 'list.items 需要 1–6 条' }
  }
  if (lines.some((line) => line.length > 24)) {
    return { key: 'items', message: 'list 每条最多 24 字' }
  }

  return null
}

function checkImage(props: WidgetProps): PropIssue | null {
  const src = textProp(props, 'src')
  if (!src || !/^https:\/\/\S+$/i.test(src) || src.length > 500) {
    return { key: 'src', message: 'image.src 必须是 https 图片地址' }
  }

  const caption = props.caption
  if (caption !== undefined && (typeof caption !== 'string' || caption.length > 24)) {
    return { key: 'caption', message: 'image.caption 最多 24 字' }
  }

  return null
}

function checkMetric(props: WidgetProps): PropIssue | null {
  const label = textProp(props, 'label')
  if (!label || !label.trim() || label.length > 12) {
    return { key: 'label', message: 'metric.label 需要 1–12 字' }
  }

  const value = props.value
  const validValue =
    typeof value === 'number' ||
    (typeof value === 'string' && value.trim().length > 0 && value.length <= 12)
  if (!validValue) {
    return { key: 'value', message: 'metric.value 需要数字或 1–12 字文本' }
  }

  const unit = props.unit
  if (unit !== undefined && (typeof unit !== 'string' || unit.length > 6)) {
    return { key: 'unit', message: 'metric.unit 最多 6 字' }
  }

  return null
}

function checkVote(props: WidgetProps): PropIssue | null {
  const question = textProp(props, 'question')
  if (!question || !question.trim() || question.length > 40) {
    return { key: 'question', message: 'vote.question 需要 1–40 字' }
  }

  const options = textProp(props, 'options')
  if (!options) return { key: 'options', message: 'vote.options 需要 2–4 个选项' }

  const choices = options
    .split(/\r?\n|\|/)
    .map((item) => item.trim())
    .filter(Boolean)

  if (choices.length < 2 || choices.length > 4) {
    return { key: 'options', message: 'vote.options 需要 2–4 个选项' }
  }
  if (choices.some((choice) => choice.length > 16)) {
    return { key: 'options', message: 'vote 每个选项最多 16 字' }
  }

  return null
}

const widgetSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(WIDGET_TYPES),
    slot: z.enum(SLOTS),
    props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    visibility: z.enum(['space', 'present', 'private']),
  })
  .superRefine((widget, ctx) => {
    if (widget.type === 'clock') {
      const format = widget.props.format
      if (format !== 'HH:mm' && format !== 'HH:mm:ss') {
        ctx.addIssue({
          code: 'custom',
          message: 'clock 只允许 HH:mm 或 HH:mm:ss',
          path: ['props', 'format'],
        })
      }
      return
    }

    if (widget.type === 'presence') {
      const show = widget.props.show
      if (show !== 'list' && show !== 'count') {
        ctx.addIssue({
          code: 'custom',
          message: 'presence 只允许 list 或 count',
          path: ['props', 'show'],
        })
      }
      return
    }

    if (widget.type === 'countdown') {
      addPropIssue(ctx, checkCountdown(widget.props))
      return
    }

    if (widget.type === 'list') {
      addPropIssue(ctx, checkList(widget.props))
      return
    }

    if (widget.type === 'image') {
      addPropIssue(ctx, checkImage(widget.props))
      return
    }

    if (widget.type === 'metric') {
      addPropIssue(ctx, checkMetric(widget.props))
      return
    }

    if (widget.type === 'vote') {
      addPropIssue(ctx, checkVote(widget.props))
      return
    }

    if (widget.type !== 'note') return

    const text = widget.props.text
    if (typeof text !== 'string') return

    const limit = noteTextLimit(widget.slot)
    if (text.length > limit) {
      ctx.addIssue({
        code: 'custom',
        message: `note 文本超过 ${limit} 字`,
        path: ['props', 'text'],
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
  mode: z.enum(THEME_MODES),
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
  const accent = spec.theme.accent

  if (accent && contrastRatio(accent, THEME_BG[spec.theme.mode]) < 4.5) {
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

