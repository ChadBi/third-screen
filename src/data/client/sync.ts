/**
 * 控制端 / 屏端的同步引擎（D046）：
 * - 本地改动先落 core/sync 的字段级 LWW 状态，再投影回 IndexedDB 供组件读取；
 * - 在线直接发 ops，离线进有界待发队列，重连或收到快照时回推；
 * - 处理 todo / calendar / drawing 与屏幕文档 doc；notebook / album 内容不经过这里（D043）。
 */
import type { CalendarEvent } from '../../core/calendar'
import type { DrawingRecord } from '../../core/drawing'
import type { ScreenDoc } from '../../core/spec/types'
import {
  applySyncOps,
  bootstrapSyncState,
  changedCalendarFields,
  changedDrawingFields,
  changedTodoFields,
  emptySyncState,
  entityKey,
  makeSyncOp,
  mergeSyncStates,
  normalizeSyncState,
  projectCalendarEvent,
  projectCalendarEvents,
  projectDrawing,
  projectDrawings,
  projectTodo,
  projectTodos,
  SYNC_OPS_PER_FRAME,
  syncOpSchema,
} from '../../core/sync'
import type { SyncDomain, SyncEntity, SyncOp, SyncState } from '../../core/sync'
import type { TodoItem } from '../../core/todo'
import { writeDocRecord } from './docs'
import { idbGetAll, idbPut, newId, notifyStore } from './idb'

const STORAGE_PREFIX = 'third-screen:sync:v1:'
const ACTOR_KEY = 'third-screen:sync-actor:v1'
const STORAGE_VERSION = 1
const PENDING_MAX = 200

export interface SyncBridge {
  /** 返回 false 表示当前离线，op 需要留在待发队列。 */
  sendOps: (ops: SyncOp[]) => boolean
}

interface StoredSync {
  version: number
  state: SyncState
  pending: SyncOp[]
}

let bridge: SyncBridge | null = null
let spaceId = ''
let actorId = ''
let state: SyncState = emptySyncState()
let pending: SyncOp[] = []
let started = false
let readyPromise: Promise<void> | null = null

function storageKey(id: string): string {
  return `${STORAGE_PREFIX}${id}`
}

function loadActorId(): string {
  try {
    const stored = localStorage.getItem(ACTOR_KEY)
    if (stored) return stored
  } catch {
    // 隐私模式读不到 localStorage 时用进程内 id，仍可保证本端戳唯一
  }

  const created = newId('dev')
  try {
    localStorage.setItem(ACTOR_KEY, created)
  } catch {
    // 忽略写入失败
  }
  return created
}

function persist(): void {
  if (!started || !spaceId) return
  const payload: StoredSync = { version: STORAGE_VERSION, state, pending }
  try {
    localStorage.setItem(storageKey(spaceId), JSON.stringify(payload))
  } catch {
    // 存不下时保留内存状态，当前会话仍可同步
  }
}

function readStored(id: string): StoredSync | null {
  try {
    const raw = localStorage.getItem(storageKey(id))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredSync>
    if (parsed.version !== STORAGE_VERSION) return null
    return {
      version: STORAGE_VERSION,
      state: normalizeSyncState(parsed.state),
      pending: Array.isArray(parsed.pending) ? parsed.pending.filter(isSyncOp) : [],
    }
  } catch {
    return null
  }
}

function isSyncOp(value: unknown): value is SyncOp {
  return syncOpSchema.safeParse(value).success
}

/** 旧版本地数据首次接入同步：把 IndexedDB 现有条目转成初始戳。 */
async function bootstrap(): Promise<SyncState> {
  const [todos, events, drawings] = await Promise.all([
    idbGetAll<TodoItem>('todos'),
    idbGetAll<CalendarEvent>('calendarEvents'),
    idbGetAll<DrawingRecord>('drawings'),
  ])
  return bootstrapSyncState(todos, events, drawings)
}

export function initSync(id: string): Promise<void> {
  if (started && spaceId === id) return readyPromise ?? Promise.resolve()
  if (readyPromise && spaceId === id) return readyPromise

  spaceId = id
  started = true
  actorId = loadActorId()

  const stored = readStored(id)
  readyPromise = (stored
    ? Promise.resolve(stored.state)
    : bootstrap()
  ).then((loaded) => {
    const current = readStored(id)
    if (current) {
      state = current.state
      pending = current.pending
      return
    }
    state = loaded
    pending = []
    persist()
  })

  return readyPromise
}

export function setSyncBridge(next: SyncBridge | null): void {
  bridge = next
  flushPendingOps()
}

function ensureReady(): Promise<void> {
  return readyPromise ?? Promise.resolve()
}

function mergePending(ops: SyncOp[]): void {
  const ids = new Set(pending.map((op) => op.id))
  for (const op of ops) {
    if (!ids.has(op.id)) {
      pending.push(op)
      ids.add(op.id)
    }
  }
  if (pending.length > PENDING_MAX) pending = pending.slice(pending.length - PENDING_MAX)
  persist()
}

function clearPending(ops: SyncOp[]): void {
  const ids = new Set(ops.map((op) => op.id))
  const next = pending.filter((op) => !ids.has(op.id))
  if (next.length === pending.length) return
  pending = next
  persist()
}

/** 帧内 op 数有上限，离线积压较多时分帧发送，避免整帧被服务端拒绝。 */
function sendOps(ops: SyncOp[]): boolean {
  if (!bridge || ops.length === 0) return false

  for (let index = 0; index < ops.length; index += SYNC_OPS_PER_FRAME) {
    const chunk = ops.slice(index, index + SYNC_OPS_PER_FRAME)
    if (!bridge.sendOps(chunk)) return false
  }
  return true
}

function dispatch(ops: SyncOp[]): void {
  if (ops.length === 0) return
  if (sendOps(ops)) return
  mergePending(ops)
}

/** 重连后补发离线改动；发送成功即出队，剩余部分靠快照合并兜底。 */
export function flushPendingOps(): void {
  if (!started || !bridge || pending.length === 0) return
  const batch = pending
  if (sendOps(batch)) {
    pending = []
    persist()
  }
}

function docRecord(entity: SyncEntity): { id: string; doc: unknown; updatedAt: number } | null {
  const field = entity.fields.json
  if (!field || typeof field.v !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(field.v)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return { id: entity.id, doc: parsed, updatedAt: field.t }
  } catch {
    return null
  }
}

async function projectEntity(domain: SyncDomain, entityId: string): Promise<void> {
  const entity = state.entities[entityKey(domain, entityId)]
  if (!entity) return

  if (domain === 'todo') {
    const item = projectTodo(entity)
    if (item) await idbPut('todos', item)
    return
  }

  if (domain === 'drawing') {
    const drawing = projectDrawing(entity)
    if (drawing) await idbPut('drawings', drawing)
    return
  }

  if (domain === 'doc') {
    const record = docRecord(entity)
    if (record) await writeDocRecord(record.id, record.doc as ScreenDoc, record.updatedAt)
    return
  }

  const event = projectCalendarEvent(entity)
  if (event) await idbPut('calendarEvents', event)
}

const STORE_BY_DOMAIN: Record<SyncDomain, 'todos' | 'calendarEvents' | 'drawings' | 'docs'> = {
  todo: 'todos',
  calendar: 'calendarEvents',
  drawing: 'drawings',
  doc: 'docs',
}

async function projectAll(): Promise<void> {
  const todos = projectTodos(state)
  const events = projectCalendarEvents(state)
  const drawings = projectDrawings(state)
  const docs = Object.values(state.entities)
    .filter((entity) => entity.domain === 'doc')
    .map(docRecord)
    .filter((record): record is NonNullable<typeof record> => record !== null)

  await Promise.all([
    ...todos.map((item) => idbPut('todos', item)),
    ...events.map((event) => idbPut('calendarEvents', event)),
    ...drawings.map((drawing) => idbPut('drawings', drawing)),
    ...docs.map((record) => writeDocRecord(record.id, record.doc as ScreenDoc, record.updatedAt)),
  ])
  notifyStore('todos')
  notifyStore('calendarEvents')
  notifyStore('drawings')
}

function makeOp(domain: SyncDomain, entityId: string, changed: Record<string, string | number | boolean>): SyncOp | null {
  if (Object.keys(changed).length === 0) return null

  const result = makeSyncOp({
    state,
    domain,
    entityId,
    changed,
    actorId,
    now: Date.now(),
    opId: newId('op'),
  })
  if (!result) return null

  state = result.state
  persist()
  return result.op
}

/** 新增 / 修改待办：只同步变化字段，完成状态与文案可并发合并。 */
export async function commitTodoItem(item: TodoItem): Promise<void> {
  if (!started) {
    await idbPut('todos', item)
    notifyStore('todos')
    return
  }

  await ensureReady()
  const entity = state.entities[entityKey('todo', item.id)]
  const current = entity ? projectTodo(entity) : null
  const op = makeOp('todo', item.id, changedTodoFields(current, item))
  if (!op) return

  await projectEntity('todo', item.id)
  notifyStore('todos')
  dispatch([op])
}

/** 删除用 deleted 墓碑字段表达，参与字段级 LWW，不会把对端新改的字段整条抹掉。 */
export async function removeTodoItem(id: string): Promise<void> {
  if (!started) {
    const rows = await idbGetAll<TodoItem>('todos')
    const item = rows.find((row) => row.id === id)
    if (item) await idbPut('todos', { ...item, deletedAt: Date.now() })
    notifyStore('todos')
    return
  }

  await ensureReady()
  const entity = state.entities[entityKey('todo', id)]
  if (!entity) return

  const op = makeOp('todo', id, { deleted: true })
  if (!op) return

  await projectEntity('todo', id)
  notifyStore('todos')
  dispatch([op])
}

export async function commitCalendarEvent(event: CalendarEvent): Promise<void> {
  if (!started) {
    await idbPut('calendarEvents', event)
    notifyStore('calendarEvents')
    return
  }

  await ensureReady()
  const entity = state.entities[entityKey('calendar', event.id)]
  const current = entity ? projectCalendarEvent(entity) : null
  const op = makeOp('calendar', event.id, changedCalendarFields(current, event))
  if (!op) return

  await projectEntity('calendar', event.id)
  notifyStore('calendarEvents')
  dispatch([op])
}

export async function removeCalendarEvent(id: string): Promise<void> {
  if (!started) {
    const rows = await idbGetAll<CalendarEvent>('calendarEvents')
    const event = rows.find((row) => row.id === id)
    if (event) await idbPut('calendarEvents', { ...event, deletedAt: Date.now() })
    notifyStore('calendarEvents')
    return
  }

  await ensureReady()
  const entity = state.entities[entityKey('calendar', id)]
  if (!entity) return

  const op = makeOp('calendar', id, { deleted: true })
  if (!op) return

  await projectEntity('calendar', id)
  notifyStore('calendarEvents')
  dispatch([op])
}

/** 整幅 LWW：每次保存只发一个 strokes 字段，后保存者覆盖前一幅。 */
export async function commitDrawing(record: DrawingRecord): Promise<void> {
  if (!started) {
    await idbPut('drawings', record)
    notifyStore('drawings')
    return
  }

  await ensureReady()
  const entity = state.entities[entityKey('drawing', record.id)]
  const current = entity ? projectDrawing(entity) : null
  const op = makeOp('drawing', record.id, changedDrawingFields(current, record))
  if (!op) return

  await projectEntity('drawing', record.id)
  notifyStore('drawings')
  dispatch([op])
}

/**
 * 编辑器「应用」：整份文档按 LWW 推给同空间其它端（D066）。
 * 内容没变就不同步，避免控制端与屏端互相刷新形成回环。
 */
export async function commitDoc(doc: ScreenDoc): Promise<void> {
  if (!started || !spaceId) return
  await ensureReady()

  const json = JSON.stringify(doc)
  const current = state.entities[entityKey('doc', spaceId)]?.fields.json
  if (current && current.v === json) return

  const op = makeOp('doc', spaceId, { json })
  if (!op) return

  await projectEntity('doc', spaceId)
  dispatch([op])
}

/** 收到对端 op：先按 payload schema 过滤，再逐字段合并并投影。 */
export async function receiveOps(raw: SyncOp[]): Promise<void> {
  if (!started) return
  await ensureReady()

  const ops = raw.filter(isSyncOp)
  if (ops.length === 0) return

  const next = applySyncOps(state, ops)
  clearPending(ops)
  if (next === state) return

  state = next
  persist()

  const touched = new Map<SyncDomain, Set<string>>()
  for (const op of ops) {
    const ids = touched.get(op.domain) ?? new Set<string>()
    ids.add(op.entityId)
    touched.set(op.domain, ids)
  }

  for (const [domain, ids] of touched) {
    for (const id of ids) await projectEntity(domain, id)
    notifyStore(STORE_BY_DOMAIN[domain])
  }
}

/**
 * 收到房间快照：字段级合并后把本地胜出的字段回推。
 * 新端由此拿到全量数据，离线端由此补齐差异。
 */
export async function receiveSnapshot(sync?: SyncState): Promise<void> {
  if (!started) return
  await ensureReady()

  const incoming = normalizeSyncState(sync ?? {})
  const merged = mergeSyncStates(state, incoming)
  state = merged.state
  pending = []
  persist()

  await projectAll()

  if (merged.push.length > 0) {
    if (!sendOps(merged.push)) mergePending(merged.push)
  }
}

/** 便于单测与排查：当前本机同步状态与待发数量（只读快照）。 */
export function inspectSync(): { state: SyncState; pending: number; actorId: string } {
  return { state, pending: pending.length, actorId }
}
