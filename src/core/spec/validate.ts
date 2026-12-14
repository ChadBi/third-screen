import { hasDataSource } from '../data/sources'
import { validateLayout } from '../layout/validate'
import { contrastRatio, isHexColor } from '../theme/contrast'
import { themeById } from '../theme/themes'
import { manifestById } from '../widgets/manifests'
import { textLimitFor } from '../widgets/manifest'
import type { LayoutNode, LayoutRole, ScreenDoc } from './types'
import { docSchema } from './doc'
import type { z } from 'zod'

export type ValidationLayer = 'json' | 'structure' | 'props' | 'layout' | 'data' | 'theme' | 'policy'

export interface ValidationIssue {
  layer: ValidationLayer
  path: Array<string | number>
  message: string
}

export type DocValidation =
  | { ok: true; doc: ScreenDoc }
  | { ok: false; issues: ValidationIssue[] }

export interface ValidateOptions {
  /** ai 会额外执行白名单与可见性策略；manual 只做通用校验。 */
  origin?: 'ai' | 'manual'
}

function toPath(path: PropertyKey[]): Array<string | number> {
  return path.map((segment) => (typeof segment === 'symbol' ? String(segment) : segment))
}

function zodIssues(error: z.ZodError, layer: ValidationLayer, base: Array<string | number>): ValidationIssue[] {
  return error.issues.map((issue) => ({
    layer,
    path: [...base, ...toPath(issue.path)],
    message: issue.message,
  }))
}

/** 从布局树推出每个块所在的角色，供文本上限与组件角色校验使用。 */
export function collectBlockRoles(layout: LayoutNode): Map<string, LayoutRole> {
  const roles = new Map<string, LayoutRole>()

  const visit = (node: LayoutNode, role: LayoutRole | null) => {
    if (node.type === 'region') {
      node.children.forEach((child) => visit(child, node.role))
      return
    }
    if (node.type === 'block') {
      if (role && !roles.has(node.ref)) roles.set(node.ref, role)
      return
    }
    if (node.type === 'stack' || node.type === 'grid') {
      node.children.forEach((child) => visit(child, role))
    }
  }

  visit(layout, null)
  return roles
}

/**
 * 六层校验的 L2–L6（L1 JSON 解析在调用方）。
 * 所有失败都返回结构化 issue，不抛错，方便 AI 修复轮与编辑器提示复用。
 */
export function validateDoc(input: unknown, options: ValidateOptions = {}): DocValidation {
  const parsed = docSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, issues: zodIssues(parsed.error, 'structure', []) }
  }

  const doc = parsed.data as ScreenDoc
  const issues: ValidationIssue[] = []

  // L3：组件 props —— 完全由 manifest 决定，不在这里写任何组件分支。
  doc.blocks.forEach((block, index) => {
    const manifest = manifestById(block.widget)
    if (!manifest) {
      issues.push({
        layer: 'structure',
        path: ['blocks', index, 'widget'],
        message: `未注册的组件 ${block.widget}`,
      })
      return
    }

    const props = manifest.props.safeParse(block.props)
    if (!props.success) {
      issues.push(...zodIssues(props.error, 'props', ['blocks', index, 'props']))
    }
  })

  // L4：布局约束。
  for (const issue of validateLayout(doc.layout, doc.blocks)) {
    issues.push({ layer: 'layout', path: issue.path, message: issue.message })
  }

  // L3 续：文本上限依赖角色，等布局检查后再按角色判断。
  const roles = collectBlockRoles(doc.layout)
  doc.blocks.forEach((block, index) => {
    const manifest = manifestById(block.widget)
    if (!manifest?.limits) return

    const role = roles.get(block.id) ?? 'main'
    const limit = textLimitFor(manifest, role)
    if (!limit) return

    const value = block.props[manifest.limits.prop]
    if (typeof value === 'string' && value.length > limit) {
      issues.push({
        layer: 'props',
        path: ['blocks', index, 'props', manifest.limits.prop],
        message: `${block.widget}.${manifest.limits.prop} 在 ${role} 最多 ${limit} 字`,
      })
    }
  })

  // L5：数据绑定。
  doc.blocks.forEach((block, index) => {
    const manifest = manifestById(block.widget)
    if (!manifest) return
    const binding = block.binding
    if (!binding) return

    if (!hasDataSource(binding.source)) {
      issues.push({
        layer: 'data',
        path: ['blocks', index, 'binding', 'source'],
        message: `未注册的数据源 ${binding.source}`,
      })
      return
    }
    if (!manifest.data.includes(binding.source)) {
      issues.push({
        layer: 'data',
        path: ['blocks', index, 'binding', 'source'],
        message: `组件 ${block.widget} 不能使用数据源 ${binding.source}`,
      })
    }
  })

  // L6a：主题存在性与对比度。
  const theme = themeById(doc.theme.id)
  if (!theme) {
    issues.push({ layer: 'theme', path: ['theme', 'id'], message: `未注册的主题 ${doc.theme.id}` })
  } else if (doc.theme.accent && isHexColor(doc.theme.accent)) {
    if (contrastRatio(doc.theme.accent, theme.tokens.bg) < 4.5) {
      issues.push({
        layer: 'theme',
        path: ['theme', 'accent'],
        message: '强调色与背景对比度不足（最低 4.5:1）',
      })
    }
  }

  // L6b：AI 策略。通用校验不受 AI 白名单影响（修复 v1 的 P0）。
  if (options.origin === 'ai') {
    doc.blocks.forEach((block, index) => {
      if (block.visibility !== 'space') {
        issues.push({
          layer: 'policy',
          path: ['blocks', index, 'visibility'],
          message: `AI 只能生成 space 可见性，收到 ${block.visibility}`,
        })
      }
    })

    if (doc.theme.accent && theme && !theme.accents.includes(doc.theme.accent)) {
      issues.push({
        layer: 'policy',
        path: ['theme', 'accent'],
        message: 'AI 的强调色必须来自主题候选色',
      })
    }
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, doc }
}

const LAYER_LABEL: Record<ValidationLayer, string> = {
  json: 'JSON',
  structure: '结构',
  props: '组件参数',
  layout: '布局',
  data: '数据源',
  theme: '主题',
  policy: 'AI 策略',
}

/** 控制端可读：层级 + 具体字段路径 + 原因。 */
export function formatIssue(issue: ValidationIssue): string {
  const path = issue.path.length > 0 ? issue.path.join('.') : '(root)'
  return `${LAYER_LABEL[issue.layer]} · ${path}: ${issue.message}`
}

export function formatIssues(issues: ValidationIssue[], limit = 6): string {
  return issues.slice(0, limit).map(formatIssue).join('；')
}
