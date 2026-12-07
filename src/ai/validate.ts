import { z } from 'zod'
import type { ScreenSpec, Slot, ThemeMode, Widget, WidgetPropValue } from '../core/model'
import { SLOTS, THEME_MODES } from '../core/model'
import { safeValidateScreenSpec, SLOT_LIMITS } from '../core/schema'
import { AI_WIDGET_TYPES } from './types'

const propValue = z.union([z.string(), z.number(), z.boolean()])

const draftWidgetSchema = z
  .object({
    type: z.enum(AI_WIDGET_TYPES),
    props: z.record(z.string(), propValue).default({}),
    visibility: z.literal('space').default('space'),
  })
  .strict()

const draftThemeSchema = z
  .object({
    mode: z.enum(THEME_MODES),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'accent 必须是 6 位十六进制颜色').optional(),
    fontScale: z.number().min(0.8).max(2),
    density: z.enum(['low', 'normal']),
  })
  .strict()

const draftSchema = z
  .object({
    title: z.string().trim().min(1).max(24),
    theme: draftThemeSchema,
    slots: z.object({
      header: z.array(draftWidgetSchema).max(SLOT_LIMITS.header),
      main: z.array(draftWidgetSchema).min(1).max(SLOT_LIMITS.main),
      ticker: z.array(draftWidgetSchema).max(SLOT_LIMITS.ticker),
      footer: z.array(draftWidgetSchema).max(SLOT_LIMITS.footer),
    }),
  })
  .strict()

export type AiSpecResult = { ok: true; spec: ScreenSpec } | { ok: false; error: string }

function toneForTheme(mode: ThemeMode): ScreenSpec['meta']['tone'] {
  if (mode === 'home-warm') return 'warm'
  return 'calm'
}

function isFullSpec(value: unknown): value is ScreenSpec {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<ScreenSpec>
  return (
    candidate.version === '1.0' &&
    typeof candidate.meta === 'object' &&
    candidate.meta !== null &&
    typeof candidate.theme === 'object' &&
    candidate.theme !== null &&
    typeof candidate.slots === 'object' &&
    candidate.slots !== null
  )
}

function toWidgets(slot: Slot, widgets: z.infer<typeof draftWidgetSchema>[]): Widget[] {
  return widgets.map((widget, index) => ({
    id: `w-ai-${slot}-${index}`,
    type: widget.type,
    slot,
    props: widget.props as Record<string, WidgetPropValue>,
    visibility: widget.visibility,
  }))
}

function fromDraft(input: unknown): AiSpecResult {
  const parsed = draftSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue?.path.join('.') ?? ''
    return {
      ok: false,
      error: path ? `${path}: ${issue?.message}` : (issue?.message ?? 'AI 生成的屏结构不合法'),
    }
  }

  const draft = parsed.data
  const slots = {} as Record<Slot, Widget[]>
  for (const slot of SLOTS) {
    slots[slot] = toWidgets(slot, draft.slots[slot])
  }

  return {
    ok: true,
    spec: {
      version: '1.0',
      meta: { title: draft.title, tone: toneForTheme(draft.theme.mode), refresh: 60 },
      theme: draft.theme,
      slots,
    },
  }
}

function findForbiddenWidget(spec: ScreenSpec): string | null {
  for (const slot of SLOTS) {
    for (const widget of spec.slots[slot]) {
      if (!(AI_WIDGET_TYPES as readonly string[]).includes(widget.type)) {
        return `AI 白名单不允许 ${widget.type} 组件`
      }
      if (widget.visibility !== 'space') {
        return `AI 白名单只允许 space 可见性，收到 ${widget.visibility}`
      }
    }
  }
  return null
}

/**
 * AI 专用校验：既接受模型输出的草稿，也接受 mode 事件里的完整 ScreenSpec。
 * 通过后仍会执行通用 Schema 与对比度校验。
 */
export function safeParseAiSpec(input: unknown): AiSpecResult {
  const normalized = isFullSpec(input) ? { ok: true as const, spec: input } : fromDraft(input)
  if (!normalized.ok) return normalized

  const forbidden = findForbiddenWidget(normalized.spec)
  if (forbidden) {
    return { ok: false, error: forbidden }
  }

  return safeValidateScreenSpec(normalized.spec)
}
