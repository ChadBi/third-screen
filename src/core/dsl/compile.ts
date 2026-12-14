import { contrastRatio, isHexColor } from '../theme/contrast'
import { themeById } from '../theme/themes'
import type { ValidationIssue } from '../spec/validate'
import { collectBlockRoles, validateDoc } from '../spec/validate'
import type {
  BlockInstance,
  Density,
  LayoutNode,
  LayoutRole,
  SizeClass,
  ScreenDoc,
  Visibility,
  WidgetProps,
} from '../spec/types'
import { clampText, mergeDefaults } from '../widgets/manifest'
import { manifestById } from '../widgets/manifests'
import type { DslBlockDraft, DslDraft } from './schema'
import { dslDraftSchema } from './schema'

export interface CompileWarning {
  path: Array<string | number>
  message: string
}

export type CompileResult =
  | { ok: true; doc: ScreenDoc; warnings: CompileWarning[] }
  | { ok: false; issues: ValidationIssue[] }

export interface CompileOptions {
  now?: number
  id?: string
  origin?: 'ai' | 'manual'
  /** 来源只影响 meta.source；策略校验仍由 origin 决定。 */
  source?: ScreenDoc['meta']['source']
}

const ROLE_ORDER: LayoutRole[] = ['header', 'main', 'aside', 'ticker', 'footer']

function issue(layer: ValidationIssue['layer'], path: Array<string | number>, message: string): ValidationIssue {
  return { layer, path, message }
}

function toPath(path: PropertyKey[]): Array<string | number> {
  return path.map((segment) => (typeof segment === 'symbol' ? String(segment) : segment))
}

function remapLayout(node: LayoutNode, ids: Map<string, string>): LayoutNode {
  switch (node.type) {
    case 'block':
      return { ...node, ref: ids.get(node.ref) ?? node.ref }
    case 'region':
      return { ...node, children: node.children.map((child) => remapLayout(child, ids)) }
    case 'stack':
    case 'grid':
      return { ...node, children: node.children.map((child) => remapLayout(child, ids)) }
    case 'spacer':
      return node
  }
}

interface PlacedBlock {
  id: string
  role: LayoutRole
  size?: SizeClass
}

/** 没有 layout 时按角色合成一棵最小树；main 必须存在。 */
function synthesizeLayout(placed: PlacedBlock[]): LayoutNode {
  const effective = placed.map((item) => ({ ...item }))
  if (effective.length > 0 && !effective.some((item) => item.role === 'main')) {
    // 模型把块都放进了别的角色时，把第一块提为 main，保证布局约束可满足。
    effective[0] = { ...effective[0], role: 'main' }
  }

  const grouped = new Map<LayoutRole, PlacedBlock[]>()
  for (const item of effective) {
    const list = grouped.get(item.role) ?? []
    list.push(item)
    grouped.set(item.role, list)
  }

  const regions: LayoutNode[] = ROLE_ORDER.filter((role) => grouped.has(role)).map((role) => {
    const items = grouped.get(role) ?? []
    const row = role === 'ticker' || role === 'footer'
    return {
      type: 'region',
      role,
      children: [
        {
          type: 'stack',
          direction: row ? 'row' : 'column',
          gap: 'md',
          padding: 'lg',
          justify: role === 'footer' ? 'end' : role === 'ticker' ? 'center' : 'start',
          align: role === 'main' ? 'stretch' : 'center',
          children: items.map((item) => ({
            type: 'block',
            ref: item.id,
            ...(item.size ? { size: item.size } : {}),
          })),
        },
      ],
    }
  })

  if (regions.length === 1) return regions[0]

  return {
    type: 'stack',
    direction: 'column',
    gap: 'md',
    padding: 'lg',
    children: regions,
  }
}

/**
 * 确定性编译器：补默认值、分配 id、归一化主题、裁剪文本。
 * 同一份 draft + 同一时间戳必须得到同一份 doc。
 */
export function compileDsl(input: unknown, options: CompileOptions = {}): CompileResult {
  const parsed = dslDraftSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((item) => issue('structure', toPath(item.path), item.message)),
    }
  }

  const draft: DslDraft = parsed.data
  const origin = options.origin ?? 'ai'
  const now = options.now ?? Date.now()
  const issues: ValidationIssue[] = []
  const warnings: CompileWarning[] = []

  const themeId = draft.theme?.id ?? 'dorm-night'
  const theme = themeById(themeId)
  if (!theme) {
    issues.push(issue('theme', ['theme', 'id'], `未注册的主题 ${themeId}`))
  }

  // 强调色归一化：对比度不足或不在 AI 候选内时回落到主题默认色。
  let accent = draft.theme?.accent
  if (accent && theme) {
    const contrastOk = isHexColor(accent) && contrastRatio(accent, theme.tokens.bg) >= 4.5
    const candidateOk = origin !== 'ai' || theme.accents.includes(accent)
    if (!contrastOk || !candidateOk) {
      warnings.push({
        path: ['theme', 'accent'],
        message: '强调色不可用，已回落到主题默认色',
      })
      accent = undefined
    }
  }

  const blocks: BlockInstance[] = []
  const placed: PlacedBlock[] = []
  const idByKey = new Map<string, string>()
  const usedKeys = new Set<string>()

  draft.blocks.forEach((item: DslBlockDraft, index) => {
    const manifest = manifestById(item.widget)
    if (!manifest) {
      issues.push(issue('structure', ['blocks', index, 'widget'], `未注册的组件 ${item.widget}`))
      return
    }

    const key = item.key ?? `b${index + 1}`
    if (usedKeys.has(key)) {
      issues.push(issue('structure', ['blocks', index, 'key'], `block key 重复：${key}`))
      return
    }
    usedKeys.add(key)

    const merged = mergeDefaults(manifest.defaults, item.props ?? {})
    const props = manifest.props.safeParse(merged)
    if (!props.success) {
      for (const propIssue of props.error.issues) {
        issues.push(
          issue('props', ['blocks', index, 'props', ...toPath(propIssue.path)], propIssue.message),
        )
      }
      return
    }

    const id = `b${index + 1}_${manifest.id}`
    idByKey.set(key, id)
    blocks.push({
      id,
      widget: manifest.id,
      widgetVersion: manifest.version,
      props: props.data as WidgetProps,
      visibility: (item.visibility ?? 'space') as Visibility,
      ...(item.size ? { size: item.size } : {}),
    })
    placed.push({ id, role: (item.role ?? 'main') as LayoutRole, ...(item.size ? { size: item.size } : {}) })
  })

  if (issues.length > 0) return { ok: false, issues }
  if (blocks.length === 0) {
    return { ok: false, issues: [issue('structure', ['blocks'], '至少需要一个组件')] }
  }

  const layout: LayoutNode = draft.layout ? remapLayout(draft.layout, idByKey) : synthesizeLayout(placed)

  // 文本裁剪依赖角色，必须等布局确定后再做。
  const roles = collectBlockRoles(layout)
  const clamped = blocks.map((block) => {
    const manifest = manifestById(block.widget)
    if (!manifest) return block
    const role = roles.get(block.id) ?? 'main'
    const nextProps = clampText(manifest, role, block.props)
    if (nextProps !== block.props) {
      warnings.push({
        path: ['blocks', block.id, 'props'],
        message: `文本超过 ${role} 的字数上限，已裁剪`,
      })
    }
    return { ...block, props: nextProps }
  })

  const density: Density = draft.density ?? 'comfortable'
  const fontScale = draft.fontScale ?? 1

  const doc: ScreenDoc = {
    version: '2.0',
    id: options.id ?? 'scr_compiled',
    title: draft.title,
    theme: { id: themeId, ...(accent ? { accent } : {}) },
    density,
    fontScale,
    layout,
    blocks: clamped,
    meta: {
      source: options.source ?? (origin === 'ai' ? 'ai' : 'manual'),
      createdAt: now,
      updatedAt: now,
    },
  }

  const validated = validateDoc(doc, { origin })
  if (!validated.ok) return { ok: false, issues: validated.issues }

  return { ok: true, doc: validated.doc, warnings }
}
