/**
 * 跨端数据同步（D046）：todo / calendar / drawing / doc 的字段级 LWW op。
 * 纯类型与常量，不依赖浏览器 API；前端与 Worker 共用。
 *
 * 设计要点：
 * - 一次本地改动只带真正变化的字段，对端改的其它字段不会被整条覆盖抹掉。
 * - 每个字段带 (lamport, 写入时钟, actor) 三元戳，比较关系是全序且可交换，
 *   因此 op 以任意顺序到达都会收敛到同一状态。
 * - 删除用 `deleted: true` 墓碑字段表达，同样参与字段级 LWW，不另开删除通道。
 * - `doc` 域整份文档只有一个 `json` 字段，按整份 LWW，用于编辑器「应用」后推到屏端（D066）。
 */

export const SYNC_DOMAINS = ['todo', 'calendar', 'drawing', 'doc'] as const
export type SyncDomain = (typeof SYNC_DOMAINS)[number]

export type SyncFieldValue = string | number | boolean

/** 字段戳：lamport 主序、写入时刻次序、actor 字典序决胜。 */
export interface FieldStamp {
  l: number
  t: number
  a: string
}

export interface FieldValue extends FieldStamp {
  v: SyncFieldValue
}

export type FieldMap = Record<string, FieldValue>

/** 可同步字段的联合值（未做戳包装），用于 diff 与本地写入。 */
export type FieldValues = Record<string, SyncFieldValue>

export interface SyncOp {
  id: string
  domain: SyncDomain
  entityId: string
  fields: FieldMap
}

export interface SyncEntity {
  domain: SyncDomain
  id: string
  fields: FieldMap
}

export interface SyncState {
  /** 本端已观察到的最大 lamport；下一次本地写入取 +1。 */
  lamport: number
  entities: Record<string, SyncEntity>
  /** 最近处理过的 op id，用于断线补发去重；容量有界。 */
  seen: string[]
}

/** 按域约束可同步字段，防止私人内容借道同步负载。 */
export const TODO_SYNC_FIELDS = [
  'listId',
  'text',
  'done',
  'group',
  'due',
  'order',
  'createdAt',
  'deleted',
] as const

export const CALENDAR_SYNC_FIELDS = [
  'date',
  'title',
  'startMin',
  'endMin',
  'allDay',
  'visibility',
  'createdAt',
  'deleted',
] as const

/** 画板整幅 LWW：只有一个字段，新整幅覆盖旧整幅（D053）。 */
export const DRAWING_SYNC_FIELDS = ['strokes'] as const

/**
 * 屏幕文档整份 LWW：只同步公开结构（布局、props 文本），
 * 照片 / 记事本正文仍按 D043 留在本机（D066）。
 */
export const DOC_SYNC_FIELDS = ['json'] as const

export const SYNC_FIELDS: Record<SyncDomain, readonly string[]> = {
  todo: TODO_SYNC_FIELDS,
  calendar: CALENDAR_SYNC_FIELDS,
  drawing: DRAWING_SYNC_FIELDS,
  doc: DOC_SYNC_FIELDS,
}

export const SYNC_ID_MAX = 80
export const SYNC_OP_ID_MAX = 160
export const SYNC_TEXT_MAX = 200
/** 画板 JSON 上限；其它字符串字段仍由 fieldIssue 按字段收紧。 */
export const SYNC_STRING_MAX = 24 * 1024
export const SYNC_OP_MAX_FIELDS = 16
export const SYNC_OPS_PER_FRAME = 100
export const SYNC_SEEN_MAX = 1000

const ENTITY_KEY_SEPARATOR = ':'

export function entityKey(domain: SyncDomain, id: string): string {
  return `${domain}${ENTITY_KEY_SEPARATOR}${id}`
}

export function emptySyncState(): SyncState {
  return { lamport: 0, entities: {}, seen: [] }
}
