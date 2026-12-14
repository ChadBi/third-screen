import { z } from 'zod'
import { CALENDAR_TITLE_MAX } from '../calendar'
import { DRAWING_MAX_BYTES, parseDrawingJson } from '../drawing'
import { TODO_GROUP_MAX, TODO_TEXT_MAX } from '../todo'
import {
  SYNC_DOMAINS,
  SYNC_FIELDS,
  SYNC_ID_MAX,
  SYNC_OP_ID_MAX,
  SYNC_OP_MAX_FIELDS,
  SYNC_OPS_PER_FRAME,
  SYNC_SEEN_MAX,
  SYNC_STRING_MAX,
  emptySyncState,
} from './types'
import type { SyncDomain, SyncOp, SyncState } from './types'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]*$/

const stampShape = {
  l: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  t: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  a: z.string().min(1).max(SYNC_ID_MAX),
}

const fieldValueSchema = z.union([
  z.object({ ...stampShape, v: z.string().max(SYNC_STRING_MAX) }),
  z.object({ ...stampShape, v: z.number().finite() }),
  z.object({ ...stampShape, v: z.boolean() }),
])

function fieldIssue(domain: SyncDomain, key: string, value: unknown): string | null {
  if (!SYNC_FIELDS[domain].includes(key)) return `字段 ${key} 不属于 ${domain} 同步范围`

  if (domain === 'drawing') {
    if (key !== 'strokes') return `字段 ${key} 不属于 drawing 同步范围`
    if (typeof value !== 'string') return 'strokes 需要 JSON 字符串'
    if (value.length > DRAWING_MAX_BYTES) return `strokes 不能超过 ${DRAWING_MAX_BYTES} 字节`
    return parseDrawingJson(value) ? null : 'strokes 不是合法的画板 JSON'
  }

  // 文档只收一份 JSON；结构与 props 的合法性由 docStore 用 validateDoc 再校验一次。
  if (domain === 'doc') {
    if (key !== 'json') return `字段 ${key} 不属于 doc 同步范围`
    if (typeof value !== 'string') return 'json 需要 JSON 字符串'
    if (value.length > SYNC_STRING_MAX) return `json 不能超过 ${SYNC_STRING_MAX} 字节`
    try {
      const parsed: unknown = JSON.parse(value)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? null
        : 'json 需要屏幕文档对象'
    } catch {
      return 'json 不是合法 JSON'
    }
  }

  if (key === 'deleted') {
    return typeof value === 'boolean' ? null : 'deleted 需要布尔值'
  }

  if (key === 'done' || key === 'allDay') {
    return typeof value === 'boolean' ? null : `${key} 需要布尔值`
  }

  if (key === 'order' || key === 'createdAt') {
    return Number.isInteger(value) && (value as number) >= 0 ? null : `${key} 需要非负整数`
  }

  // M2 日程时间段：startMin 0–1439、endMin 1–1440；跨字段先后由写入端保证。
  if (key === 'startMin') {
    return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 1439
      ? null
      : 'startMin 需要 0–1439 的整数'
  }
  if (key === 'endMin') {
    return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 1440
      ? null
      : 'endMin 需要 1–1440 的整数'
  }

  if (key === 'visibility') {
    // todo / calendar 都只允许空间可见；private 内容永不上云（D043 / D046）。
    return value === 'space' ? null : 'visibility 只允许 space'
  }

  if (key === 'due' || key === 'date') {
    if (typeof value !== 'string') return `${key} 需要日期字符串`
    if (key === 'due' && value === '') return null
    return DATE_PATTERN.test(value) ? null : `${key} 格式应为 YYYY-MM-DD`
  }

  if (typeof value !== 'string') return `${key} 需要字符串`

  if (key === 'text') {
    if (!value.trim() || value.length > TODO_TEXT_MAX) return `text 需要 1–${TODO_TEXT_MAX} 字`
    return null
  }
  if (key === 'title') {
    if (!value.trim() || value.length > CALENDAR_TITLE_MAX) {
      return `title 需要 1–${CALENDAR_TITLE_MAX} 字`
    }
    return null
  }
  if (key === 'listId') {
    return value.length > 0 && value.length <= SYNC_ID_MAX ? null : `listId 需要 1–${SYNC_ID_MAX} 字`
  }
  if (key === 'group') {
    return value.length <= TODO_GROUP_MAX ? null : `group 最多 ${TODO_GROUP_MAX} 字`
  }

  return null
}

export const syncOpSchema = z
  .object({
    id: z.string().min(1).max(SYNC_OP_ID_MAX),
    domain: z.enum(SYNC_DOMAINS),
    entityId: z.string().min(1).max(SYNC_ID_MAX).regex(ID_PATTERN, 'entityId 含非法字符'),
    fields: z.record(z.string(), fieldValueSchema),
  })
  .superRefine((op, ctx) => {
    const keys = Object.keys(op.fields)
    if (keys.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'op.fields 不能为空', path: ['fields'] })
      return
    }
    if (keys.length > SYNC_OP_MAX_FIELDS) {
      ctx.addIssue({
        code: 'custom',
        message: `单条 op 最多 ${SYNC_OP_MAX_FIELDS} 个字段`,
        path: ['fields'],
      })
      return
    }

    for (const key of keys) {
      const issue = fieldIssue(op.domain, key, op.fields[key]?.v)
      if (issue) ctx.addIssue({ code: 'custom', message: issue, path: ['fields', key] })
    }
  })

export const syncOpsSchema = z.array(syncOpSchema).min(1).max(SYNC_OPS_PER_FRAME)

const syncEntitySchema = z.object({
  domain: z.enum(SYNC_DOMAINS),
  id: z.string().min(1).max(SYNC_ID_MAX),
  fields: z.record(z.string(), fieldValueSchema),
})

export const syncStateSchema = z.object({
  lamport: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  entities: z.record(z.string(), syncEntitySchema),
  seen: z.array(z.string().min(1).max(SYNC_OP_ID_MAX)).max(SYNC_SEEN_MAX),
})

/** 解析同步 op 帧；任何一条不合法整帧拒绝，避免半截数据落库。 */
export function parseSyncOps(input: unknown): SyncOp[] | null {
  const result = syncOpsSchema.safeParse(input)
  return result.success ? result.data : null
}

/** 旧快照可能没有 sync 字段；解析失败时回退空状态，不影响主流程。 */
export function normalizeSyncState(input: unknown): SyncState {
  const result = syncStateSchema.safeParse(input)
  return result.success ? result.data : emptySyncState()
}
