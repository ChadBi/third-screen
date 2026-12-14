import { isAllDayEvent } from '../calendar'
import type { CalendarEvent } from '../calendar'
import { parseDrawingJson, serializeDrawing, trimDrawing } from '../drawing'
import type { DrawingRecord } from '../drawing'
import type { TodoItem } from '../todo'
import {
  SYNC_SEEN_MAX,
  entityKey,
  emptySyncState,
} from './types'
import type {
  FieldMap,
  FieldStamp,
  FieldValue,
  FieldValues,
  SyncDomain,
  SyncEntity,
  SyncOp,
  SyncState,
} from './types'

/** 字段比较：lamport → 写入时刻 → actor → 值；全序保证任意到达顺序收敛。 */
export function compareStamp(left: FieldStamp, right: FieldStamp): number {
  if (left.l !== right.l) return left.l - right.l
  if (left.t !== right.t) return left.t - right.t
  if (left.a === right.a) return 0
  return left.a < right.a ? -1 : 1
}

function valueKey(value: FieldValue['v']): string {
  if (typeof value === 'string') return `s:${value}`
  if (typeof value === 'number') return `n:${value}`
  return `b:${value ? 1 : 0}`
}

export function compareField(left: FieldValue, right: FieldValue): number {
  const stamp = compareStamp(left, right)
  if (stamp !== 0) return stamp
  const a = valueKey(left.v)
  const b = valueKey(right.v)
  if (a === b) return 0
  return a < b ? -1 : 1
}

export function maxOpLamport(op: SyncOp): number {
  let max = 0
  for (const field of Object.values(op.fields)) {
    if (field.l > max) max = field.l
  }
  return max
}

function pushSeen(seen: string[], id: string): string[] {
  if (seen.includes(id)) return seen
  const next = [...seen, id]
  return next.length > SYNC_SEEN_MAX ? next.slice(next.length - SYNC_SEEN_MAX) : next
}

/** 应用单条 op；重复 id 直接返回原状态，保证断线补发不重复。 */
export function applySyncOp(state: SyncState, op: SyncOp): SyncState {
  if (state.seen.includes(op.id)) return state

  const key = entityKey(op.domain, op.entityId)
  const entity = state.entities[key]
  const fields: FieldMap = entity ? { ...entity.fields } : {}
  let changed = !entity

  for (const [name, value] of Object.entries(op.fields)) {
    const current = fields[name]
    if (!current || compareField(value, current) > 0) {
      fields[name] = value
      changed = true
    }
  }

  return {
    lamport: Math.max(state.lamport, maxOpLamport(op)),
    entities: changed
      ? { ...state.entities, [key]: { domain: op.domain, id: op.entityId, fields } }
      : state.entities,
    seen: pushSeen(state.seen, op.id),
  }
}

export function applySyncOps(state: SyncState, ops: SyncOp[]): SyncState {
  let next = state
  for (const op of ops) next = applySyncOp(next, op)
  return next
}

export interface MergeResult {
  state: SyncState
  /** 本地比远端新的字段，合并后需要推回对端，保证离线改动不丢。 */
  push: SyncOp[]
}

function shortHash(value: string): string {
  let a = 2166136261
  let b = 5381
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    a ^= code
    a = Math.imul(a, 16777619)
    b = Math.imul(b, 33) ^ code
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

function reconcileOpId(key: string, fields: FieldMap): string {
  const signature = Object.keys(fields)
    .sort()
    .map((name) => {
      const field = fields[name]
      return field ? `${name}=${field.l}.${field.t}.${field.a}.${valueKey(field.v)}` : name
    })
    .join('|')
  return `r${shortHash(`${key}|${signature}`)}`
}

function mergeSeen(left: string[], right: string[]): string[] {
  const merged: string[] = []
  for (const id of [...left, ...right]) {
    if (!merged.includes(id)) merged.push(id)
  }
  return merged.length > SYNC_SEEN_MAX ? merged.slice(merged.length - SYNC_SEEN_MAX) : merged
}

/**
 * 合并本机与远端全量同步状态（重连 / 新端入房）。
 * 结果按字段取新，同时给出本地胜出的字段用于回推。
 */
export function mergeSyncStates(local: SyncState, remote: SyncState): MergeResult {
  const entities: Record<string, SyncEntity> = {}
  for (const [key, entity] of Object.entries(remote.entities)) {
    entities[key] = { ...entity, fields: { ...entity.fields } }
  }

  const push: SyncOp[] = []
  for (const [key, localEntity] of Object.entries(local.entities)) {
    const remoteEntity = entities[key]
    const fields: FieldMap = remoteEntity ? { ...remoteEntity.fields } : {}
    const winning: FieldMap = {}

    for (const [name, value] of Object.entries(localEntity.fields)) {
      const current = fields[name]
      if (!current || compareField(value, current) > 0) {
        fields[name] = value
        winning[name] = value
      }
    }

    if (Object.keys(winning).length > 0) {
      push.push({
        id: reconcileOpId(key, winning),
        domain: localEntity.domain,
        entityId: localEntity.id,
        fields: winning,
      })
    }

    entities[key] = { domain: localEntity.domain, id: localEntity.id, fields }
  }

  return {
    state: {
      lamport: Math.max(local.lamport, remote.lamport),
      entities,
      seen: mergeSeen(local.seen, remote.seen),
    },
    push,
  }
}

function stampFields(values: FieldValues, stamp: FieldStamp): FieldMap {
  const fields: FieldMap = {}
  for (const [name, value] of Object.entries(values)) {
    fields[name] = { ...stamp, v: value }
  }
  return fields
}

export function todoSyncFields(item: TodoItem): FieldValues {
  return {
    listId: item.listId,
    text: item.text,
    done: item.done,
    group: item.group ?? '',
    due: item.due ?? '',
    order: item.order,
    createdAt: item.createdAt,
    deleted: item.deletedAt !== undefined,
  }
}

export function calendarSyncFields(event: CalendarEvent): FieldValues {
  const allDay = isAllDayEvent(event)
  return {
    date: event.date,
    title: event.title,
    ...(!allDay && event.startMin !== undefined && event.endMin !== undefined
      ? { startMin: event.startMin, endMin: event.endMin }
      : {}),
    allDay,
    visibility: event.visibility,
    createdAt: event.createdAt,
    deleted: event.deletedAt !== undefined,
  }
}

export function drawingSyncFields(record: DrawingRecord): FieldValues {
  return { strokes: serializeDrawing(trimDrawing(record.data)) }
}

/** 整幅 LWW：只有笔迹 JSON 变化才产生 op，避免无意义流量。 */
export function changedDrawingFields(
  current: DrawingRecord | null,
  next: DrawingRecord,
): FieldValues {
  const value = serializeDrawing(trimDrawing(next.data))
  const previous = current ? serializeDrawing(trimDrawing(current.data)) : null
  if (previous === value) return {}
  return { strokes: value }
}

/** 本机旧数据首次接入同步：用原 updatedAt / actor 做初始戳，不伪造"刚刚修改"。 */
export function bootstrapSyncState(
  todos: TodoItem[],
  events: CalendarEvent[],
  drawings: DrawingRecord[] = [],
): SyncState {
  const state = emptySyncState()

  for (const item of todos) {
    state.entities[entityKey('todo', item.id)] = {
      domain: 'todo',
      id: item.id,
      fields: stampFields(todoSyncFields(item), {
        l: 0,
        t: item.updatedAt,
        a: item.actorId || 'local',
      }),
    }
  }

  for (const event of events) {
    state.entities[entityKey('calendar', event.id)] = {
      domain: 'calendar',
      id: event.id,
      fields: stampFields(calendarSyncFields(event), {
        l: 0,
        t: event.updatedAt,
        a: event.actorId || 'local',
      }),
    }
  }

  for (const drawing of drawings) {
    state.entities[entityKey('drawing', drawing.id)] = {
      domain: 'drawing',
      id: drawing.id,
      fields: stampFields(drawingSyncFields(drawing), {
        l: 0,
        t: drawing.updatedAt,
        a: drawing.actorId || 'local',
      }),
    }
  }

  return state
}

/** 只返回真正变化的字段，避免整条覆盖对端并发修改。 */
export function changedTodoFields(current: TodoItem | null, next: TodoItem): FieldValues {
  const previous = current ? todoSyncFields(current) : null
  const all = todoSyncFields(next)
  const changed: FieldValues = {}

  for (const [name, value] of Object.entries(all)) {
    if (name === 'deleted' && value === false) continue
    if (previous && previous[name] === value) continue
    if (!previous && (name === 'group' || name === 'due') && value === '') continue
    changed[name] = value
  }

  return changed
}

export function changedCalendarFields(
  current: CalendarEvent | null,
  next: CalendarEvent,
): FieldValues {
  const previous = current ? calendarSyncFields(current) : null
  const all = calendarSyncFields(next)
  const changed: FieldValues = {}

  for (const [name, value] of Object.entries(all)) {
    if (name === 'deleted' && value === false) continue
    if (previous && previous[name] === value) continue
    changed[name] = value
  }

  return changed
}

export interface MakeOpInput {
  state: SyncState
  domain: SyncDomain
  entityId: string
  changed: FieldValues
  actorId: string
  now: number
  opId: string
}

export interface MakeOpResult {
  op: SyncOp
  state: SyncState
}

/** 本地写入：一次改动共享一个 lamport，逐字段打戳后立即应用。 */
export function makeSyncOp(input: MakeOpInput): MakeOpResult | null {
  const entries = Object.entries(input.changed)
  if (entries.length === 0) return null

  const lamport = input.state.lamport + 1
  const at = Math.max(0, Math.round(input.now))
  const fields: FieldMap = {}
  for (const [name, value] of entries) {
    fields[name] = { l: lamport, t: at, a: input.actorId, v: value }
  }

  const op: SyncOp = {
    id: input.opId,
    domain: input.domain,
    entityId: input.entityId,
    fields,
  }

  return { op, state: applySyncOp({ ...input.state, lamport }, op) }
}

function stringField(fields: FieldMap, name: string): string | undefined {
  const field = fields[name]
  return typeof field?.v === 'string' ? field.v : undefined
}

function numberField(fields: FieldMap, name: string): number | undefined {
  const field = fields[name]
  return typeof field?.v === 'number' ? field.v : undefined
}

function booleanField(fields: FieldMap, name: string): boolean | undefined {
  const field = fields[name]
  return typeof field?.v === 'boolean' ? field.v : undefined
}

function latestStamp(fields: FieldMap): FieldStamp | null {
  let latest: FieldStamp | null = null
  for (const field of Object.values(fields)) {
    if (!latest || compareStamp(field, latest) > 0) latest = field
  }
  return latest
}

export function projectTodo(entity: SyncEntity): TodoItem | null {
  const text = stringField(entity.fields, 'text')
  const listId = stringField(entity.fields, 'listId')
  if (!text || !listId) return null

  const createdAt = numberField(entity.fields, 'createdAt') ?? 0
  const latest = latestStamp(entity.fields)
  const group = stringField(entity.fields, 'group')
  const due = stringField(entity.fields, 'due')
  const deleted = booleanField(entity.fields, 'deleted') === true

  return {
    id: entity.id,
    listId,
    text,
    done: booleanField(entity.fields, 'done') ?? false,
    ...(group ? { group } : {}),
    ...(due ? { due } : {}),
    order: numberField(entity.fields, 'order') ?? createdAt,
    createdAt,
    updatedAt: latest?.t ?? createdAt,
    actorId: latest?.a ?? 'local',
    ...(deleted ? { deletedAt: entity.fields.deleted?.t ?? latest?.t ?? createdAt } : {}),
  }
}

export function projectCalendarEvent(entity: SyncEntity): CalendarEvent | null {
  const date = stringField(entity.fields, 'date')
  const title = stringField(entity.fields, 'title')
  if (!date || !title) return null

  const createdAt = numberField(entity.fields, 'createdAt') ?? 0
  const latest = latestStamp(entity.fields)
  const deleted = booleanField(entity.fields, 'deleted') === true
  const startMin = numberField(entity.fields, 'startMin')
  const endMin = numberField(entity.fields, 'endMin')
  // allDay 是“清除时间段”的唯一信号；缺省时由 startMin 是否存在推导。
  const allDay = booleanField(entity.fields, 'allDay') ?? startMin === undefined
  // 字段级合并可能拼出不合法区间，此时退回全天，避免把日程渲染成负时长。
  const timed =
    !allDay && startMin !== undefined && endMin !== undefined && endMin > startMin

  return {
    id: entity.id,
    date,
    title,
    ...(timed ? { startMin, endMin } : {}),
    allDay: !timed,
    visibility: 'space',
    createdAt,
    updatedAt: latest?.t ?? createdAt,
    actorId: latest?.a ?? 'local',
    ...(deleted ? { deletedAt: entity.fields.deleted?.t ?? latest?.t ?? createdAt } : {}),
  }
}

export function projectTodos(state: SyncState): TodoItem[] {
  const items: TodoItem[] = []
  for (const entity of Object.values(state.entities)) {
    if (entity.domain !== 'todo') continue
    const item = projectTodo(entity)
    if (item) items.push(item)
  }
  return items
}

export function projectCalendarEvents(state: SyncState): CalendarEvent[] {
  const events: CalendarEvent[] = []
  for (const entity of Object.values(state.entities)) {
    if (entity.domain !== 'calendar') continue
    const event = projectCalendarEvent(entity)
    if (event) events.push(event)
  }
  return events
}

export function projectDrawing(entity: SyncEntity): DrawingRecord | null {
  const strokes = stringField(entity.fields, 'strokes')
  if (!strokes) return null
  const data = parseDrawingJson(strokes)
  if (!data) return null

  const latest = latestStamp(entity.fields)
  return {
    id: entity.id,
    data,
    updatedAt: latest?.t ?? 0,
    actorId: latest?.a ?? 'local',
  }
}

export function projectDrawings(state: SyncState): DrawingRecord[] {
  const drawings: DrawingRecord[] = []
  for (const entity of Object.values(state.entities)) {
    if (entity.domain !== 'drawing') continue
    const drawing = projectDrawing(entity)
    if (drawing) drawings.push(drawing)
  }
  return drawings
}
