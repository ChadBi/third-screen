import { compareDateKey, localDateKey } from './dates'
import type { PerfTier } from './spec/types'

/** M1 待办模型：扁平结构，今日由 due + 本地日期推导（不做今日快照）。 */
export interface TodoItem {
  id: string
  listId: string
  text: string
  done: boolean
  group?: string
  /** YYYY-MM-DD */
  due?: string
  /** 分数索引；M1 由创建时间生成，支持后续拖拽。 */
  order: number
  createdAt: number
  updatedAt: number
  deletedAt?: number
  actorId: string
}

export type TodoView = 'today' | 'all'
export type TodoSort = 'manual' | 'due' | 'created'
export type TodoGroupBy = 'none' | 'group'

export interface TodoSelectOptions {
  view: TodoView
  showDone: boolean
  sort: TodoSort
  now: number
  today?: string
}

export interface TodoGroup {
  name: string
  items: TodoItem[]
}

export const TODO_TEXT_MAX = 40
export const TODO_GROUP_MAX = 10
export const TODO_LIST_MAX = 200
export const TODO_LOW_VISIBLE = 5

function active(items: TodoItem[]): TodoItem[] {
  return items.filter((item) => !item.deletedAt)
}

function dueOf(item: TodoItem): string {
  return item.due ?? '9999-12-31'
}

/** 今日语义：今天到期或已过期 + 无日期；已完成项由 showDone 决定。 */
export function isTodoInToday(item: TodoItem, today: string): boolean {
  if (!item.due) return true
  return compareDateKey(item.due, today) <= 0
}

export function selectTodos(items: TodoItem[], options: TodoSelectOptions): TodoItem[] {
  const today = options.today ?? localDateKey(options.now)

  const selected = active(items).filter((item) => {
    if (!options.showDone && item.done) return false
    if (options.view === 'today' && !isTodoInToday(item, today)) return false
    return true
  })

  const sorted = [...selected]
  switch (options.sort) {
    case 'due':
      sorted.sort((left, right) => compareDateKey(dueOf(left), dueOf(right)) || left.order - right.order)
      break
    case 'created':
      sorted.sort((left, right) => left.createdAt - right.createdAt)
      break
    case 'manual':
      sorted.sort((left, right) => left.order - right.order || left.createdAt - right.createdAt)
      break
  }

  return sorted
}

export function groupTodos(items: TodoItem[]): TodoGroup[] {
  const groups: TodoGroup[] = []
  const index = new Map<string, TodoGroup>()

  for (const item of items) {
    const name = (item.group?.trim() || '其他').slice(0, TODO_GROUP_MAX)
    let group = index.get(name)
    if (!group) {
      group = { name, items: [] }
      index.set(name, group)
      groups.push(group)
    }
    group.items.push(item)
  }

  return groups
}

/** 低配固定 5 条；其余按 props 的 3–20 收敛。 */
export function visibleTodoCount(maxVisible: number, lowTier: boolean): number {
  if (lowTier) return TODO_LOW_VISIBLE
  return Math.min(20, Math.max(3, Math.round(maxVisible)))
}

export interface TodoWindow {
  start: number
  end: number
  topOffset: number
  bottomOffset: number
}

/**
 * 固定行高窗口化：200 条只挂载一屏 + 少量缓冲，DOM 不会线性增长。
 * start 由滚动位置换算，调用方负责测量行高。
 */
export function todoWindow(total: number, start: number, size: number): TodoWindow {
  const safeSize = Math.max(1, Math.round(size))
  const safeTotal = Math.max(0, Math.round(total))
  const safeStart = Math.min(Math.max(0, Math.round(start)), Math.max(0, safeTotal - safeSize))

  return {
    start: safeStart,
    end: Math.min(safeTotal, safeStart + safeSize),
    topOffset: safeStart,
    bottomOffset: Math.max(0, safeTotal - safeStart - safeSize),
  }
}

/**
 * 窗口行数由容器可用高度决定：至少覆盖整屏，再多留缓冲。
 * 固定 14 行会让 hero 这类高容器在滚到底时留下看不到的尾部条目（BUG-02）。
 * 中端只留 1 行缓冲，低端不启用窗口化（固定 5 条）。
 */
export function todoWindowSize(
  viewHeight: number,
  rowHeight: number,
  baseCount: number,
  perfTier: PerfTier = 'high',
): number {
  const base = Math.max(3, Math.round(baseCount))
  const viewRows = rowHeight > 0 ? Math.ceil(viewHeight / rowHeight) : 0
  if (perfTier === 'mid') return Math.max(base + 1, viewRows)
  return Math.max(base + 2, viewRows + 1)
}

export function toggleTodo(item: TodoItem, done: boolean, now: number, actorId: string): TodoItem {
  return { ...item, done, updatedAt: now, actorId }
}

/** 截止徽标 ≤5 字：今天 / 明天 / 周X / 逾期。 */
export function dueLabel(due: string | undefined, today: string): string {
  if (!due) return ''
  if (due === today) return '今天'
  if (due < today) return '逾期'
  const tomorrow = new Date(`${today}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const next = tomorrow.toISOString().slice(0, 10)
  if (due === next) return '明天'
  const weekday = new Date(`${due}T00:00:00Z`).getUTCDay()
  return `周${['日', '一', '二', '三', '四', '五', '六'][weekday]}`
}

export interface TodoProgress {
  done: number
  total: number
  label: string
}

export function todoProgress(items: TodoItem[]): TodoProgress {
  const current = active(items)
  const done = current.filter((item) => item.done).length
  return { done, total: current.length, label: `${done}/${current.length} 完成` }
}

export function createTodoItem(input: {
  id: string
  listId: string
  text: string
  now: number
  actorId: string
  group?: string
  due?: string
}): TodoItem {
  return {
    id: input.id,
    listId: input.listId,
    text: input.text.trim().slice(0, TODO_TEXT_MAX),
    done: false,
    ...(input.group ? { group: input.group.slice(0, TODO_GROUP_MAX) } : {}),
    ...(input.due ? { due: input.due } : {}),
    order: input.now,
    createdAt: input.now,
    updatedAt: input.now,
    actorId: input.actorId,
  }
}
