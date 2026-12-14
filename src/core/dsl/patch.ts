import { densitySchema, visibilitySchema } from '../spec/doc'
import { layoutNodeSchema, sizeClassSchema } from '../layout/schema'
import type { ValidationIssue } from '../spec/validate'
import { validateDoc } from '../spec/validate'
import type { PropValue, ScreenDoc } from '../spec/types'

/** 受限 patch：只允许改内容、尺寸、主题与整棵布局，不允许改 id / 结构外字段。 */
export interface PatchOp {
  op: 'replace' | 'add' | 'remove'
  path: string
  value?: unknown
}

export type PatchResult =
  | { ok: true; doc: ScreenDoc }
  | { ok: false; issues: ValidationIssue[] }

export interface PatchOptions {
  origin?: 'ai' | 'manual'
  now?: number
}

const PROP_NAME = /^[a-zA-Z0-9_-]{1,40}$/

function fail(message: string, path: string): { ok: false; issues: ValidationIssue[] } {
  return { ok: false, issues: [{ layer: 'policy', path: ['patch'], message: `${message}：${path}` }] }
}

function clone(doc: ScreenDoc): ScreenDoc {
  return JSON.parse(JSON.stringify(doc)) as ScreenDoc
}

function isScalar(value: unknown): value is PropValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

function toPath(path: PropertyKey[]): Array<string | number> {
  return path.map((segment) => (typeof segment === 'symbol' ? String(segment) : segment))
}

/**
 * 修改类请求走 patch，不重发整份文档；应用后仍执行完整六层校验，
 * 任何一步失败都返回 issue，调用方保留原文档。
 */
export function applyPatch(doc: ScreenDoc, ops: PatchOp[], options: PatchOptions = {}): PatchResult {
  const next = clone(doc)

  for (const item of ops) {
    const segments = item.path.split('/').slice(1)
    if (!item.path.startsWith('/') || segments.some((segment) => segment.length === 0)) {
      return fail('patch 路径格式不合法', item.path)
    }

    const [head, second, third, fourth] = segments

    if (segments.length === 1 && head === 'title' && item.op === 'replace') {
      if (typeof item.value !== 'string' || !item.value.trim() || item.value.length > 24) {
        return fail('title 需要 1–24 字', item.path)
      }
      next.title = item.value.trim()
      continue
    }

    if (head === 'theme' && segments.length === 2 && second === 'id' && item.op === 'replace') {
      if (typeof item.value !== 'string' || !item.value.trim()) {
        return fail('theme.id 不合法', item.path)
      }
      next.theme = { ...next.theme, id: item.value }
      continue
    }

    if (head === 'theme' && segments.length === 2 && second === 'accent') {
      if (item.op === 'remove') {
        next.theme = { id: next.theme.id }
        continue
      }
      if (typeof item.value !== 'string') return fail('accent 需要颜色字符串', item.path)
      next.theme = { ...next.theme, accent: item.value }
      continue
    }

    if (segments.length === 1 && head === 'density' && item.op === 'replace') {
      const parsed = densitySchema.safeParse(item.value)
      if (!parsed.success) return fail('density 不合法', item.path)
      next.density = parsed.data
      continue
    }

    if (segments.length === 1 && head === 'fontScale' && item.op === 'replace') {
      if (typeof item.value !== 'number' || item.value < 0.85 || item.value > 1.5) {
        return fail('fontScale 需要 0.85–1.5', item.path)
      }
      next.fontScale = item.value
      continue
    }

    if (segments.length === 1 && head === 'layout' && item.op === 'replace') {
      const parsed = layoutNodeSchema.safeParse(item.value)
      if (!parsed.success) {
        return {
          ok: false,
          issues: parsed.error.issues.map((issue) => ({
            layer: 'structure',
            path: ['layout', ...toPath(issue.path)],
            message: issue.message,
          })),
        }
      }
      next.layout = parsed.data
      continue
    }

    if (head === 'blocks' && second) {
      const block = next.blocks.find((candidate) => candidate.id === second)
      if (!block) return fail('块不存在', item.path)

      if (segments.length === 3 && third === 'size') {
        if (item.op === 'remove') {
          delete block.size
          continue
        }
        const parsed = sizeClassSchema.safeParse(item.value)
        if (!parsed.success) return fail('size 不合法', item.path)
        block.size = parsed.data
        continue
      }

      if (segments.length === 3 && third === 'visibility' && item.op === 'replace') {
        const parsed = visibilitySchema.safeParse(item.value)
        if (!parsed.success) return fail('visibility 不合法', item.path)
        block.visibility = parsed.data
        continue
      }

      if (segments.length === 4 && third === 'props' && fourth) {
        if (!PROP_NAME.test(fourth)) return fail('props 字段名不合法', item.path)
        if (item.op === 'remove') {
          delete block.props[fourth]
          continue
        }
        if (!isScalar(item.value)) return fail('props 只允许字符串/数字/布尔', item.path)
        block.props = { ...block.props, [fourth]: item.value }
        continue
      }
    }

    return fail('不支持的 patch 路径', item.path)
  }

  next.meta = { ...next.meta, updatedAt: options.now ?? Date.now() }

  const validated = validateDoc(next, { origin: options.origin ?? 'ai' })
  if (!validated.ok) return { ok: false, issues: validated.issues }

  return { ok: true, doc: validated.doc }
}
