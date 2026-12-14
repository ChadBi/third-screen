import { describe, expect, it } from 'vitest'
import { bootstrapSyncState, projectCalendarEvent, projectTodo } from '../../src/core/sync'
import {
  applySyncOp,
  applySyncOps,
  changedTodoFields,
  compareField,
  emptySyncState,
  entityKey,
  makeSyncOp,
  mergeSyncStates,
  projectTodos,
} from '../../src/core/sync'
import type {
  FieldMap,
  FieldStamp,
  SyncDomain,
  SyncFieldValue,
  SyncOp,
  SyncState,
} from '../../src/core/sync'
import type { TodoItem } from '../../src/core/todo'

function fv(value: SyncFieldValue, l: number, t: number, a: string) {
  return { l, t, a, v: value }
}

function op(id: string, domain: SyncDomain, entityId: string, fields: FieldMap): SyncOp {
  return { id, domain, entityId, fields }
}

function baseTodoOp(id = 'todo_1'): SyncOp {
  return op('op-base', 'todo', id, {
    listId: fv('list_default', 1, 1_000, 'dev-a'),
    text: fv('买牛奶', 1, 1_000, 'dev-a'),
    done: fv(false, 1, 1_000, 'dev-a'),
    order: fv(1_000, 1, 1_000, 'dev-a'),
    createdAt: fv(1_000, 1, 1_000, 'dev-a'),
  })
}

function stateOf(...ops: SyncOp[]): SyncState {
  return applySyncOps(emptySyncState(), ops)
}

function todoItem(overrides: Partial<TodoItem> = {}): TodoItem {
  return {
    id: 'todo_1',
    listId: 'list_default',
    text: '买牛奶',
    done: false,
    order: 1_000,
    createdAt: 1_000,
    updatedAt: 1_000,
    actorId: 'dev-a',
    ...overrides,
  }
}

describe('字段级 LWW', () => {
  it('两端改不同字段时合并保留双方修改', () => {
    const base = stateOf(baseTodoOp())
    const left = applySyncOp(base, op('op-a', 'todo', 'todo_1', { text: fv('买面包', 2, 2_000, 'dev-a') }))
    const right = applySyncOp(base, op('op-b', 'todo', 'todo_1', { done: fv(true, 2, 2_100, 'dev-b') }))

    const leftThenRight = applySyncOps(left, [op('op-b', 'todo', 'todo_1', { done: fv(true, 2, 2_100, 'dev-b') })])
    const rightThenLeft = applySyncOps(right, [op('op-a', 'todo', 'todo_1', { text: fv('买面包', 2, 2_000, 'dev-a') })])

    const itemLeft = projectTodo(leftThenRight.entities[entityKey('todo', 'todo_1')]!)
    const itemRight = projectTodo(rightThenLeft.entities[entityKey('todo', 'todo_1')]!)

    expect(itemLeft?.text).toBe('买面包')
    expect(itemLeft?.done).toBe(true)
    expect(itemRight).toEqual(itemLeft)
  })

  it('同一字段按 lamport 取新，不按到达顺序', () => {
    const base = stateOf(baseTodoOp())
    const newer = op('op-new', 'todo', 'todo_1', { text: fv('新文案', 5, 5_000, 'dev-b') })
    const older = op('op-old', 'todo', 'todo_1', { text: fv('旧文案', 3, 9_000, 'dev-a') })

    const a = projectTodo(applySyncOps(base, [newer, older]).entities[entityKey('todo', 'todo_1')]!)
    const b = projectTodo(applySyncOps(base, [older, newer]).entities[entityKey('todo', 'todo_1')]!)

    expect(a?.text).toBe('新文案')
    expect(b?.text).toBe('新文案')
  })

  it('lamport 相同时依次比较写入时刻与 actor，保证全序', () => {
    const early = fv('甲', 2, 1_000, 'dev-a')
    const late = fv('乙', 2, 2_000, 'dev-a')
    const sameTimeA = fv('丙', 2, 2_000, 'dev-a')
    const sameTimeB = fv('丁', 2, 2_000, 'dev-b')

    expect(compareField(late, early)).toBeGreaterThan(0)
    expect(compareField(sameTimeB, sameTimeA)).toBeGreaterThan(0)
    expect(compareField(early, early)).toBe(0)
  })

  it('重复 op id 幂等，不会重复生效', () => {
    const once = stateOf(baseTodoOp())
    const twice = applySyncOp(once, baseTodoOp())

    expect(twice).toBe(once)
    expect(twice.seen.filter((id) => id === 'op-base')).toHaveLength(1)
  })

  it('删除墓碑不会被更早的编辑复活，但保留之后对其它字段的修改', () => {
    const base = stateOf(baseTodoOp())
    const deleted = applySyncOp(base, op('op-del', 'todo', 'todo_1', { deleted: fv(true, 2, 2_000, 'dev-a') }))
    const staleEdit = applySyncOp(deleted, op('op-stale', 'todo', 'todo_1', { text: fv('旧改', 1, 500, 'dev-b') }))
    const laterEdit = applySyncOp(deleted, op('op-later', 'todo', 'todo_1', { text: fv('新改', 3, 3_000, 'dev-b') }))

    const afterStale = projectTodo(staleEdit.entities[entityKey('todo', 'todo_1')]!)
    const afterLater = projectTodo(laterEdit.entities[entityKey('todo', 'todo_1')]!)

    expect(afterStale?.deletedAt).toBe(2_000)
    expect(afterStale?.text).toBe('买牛奶')
    expect(afterLater?.deletedAt).toBe(2_000)
    expect(afterLater?.text).toBe('新改')
    expect(projectTodos(laterEdit).filter((item) => !item.deletedAt)).toHaveLength(0)
  })
})

describe('投影与 diff', () => {
  it('todo 实体投影完整字段，空 group / due 不出现', () => {
    const item = projectTodo(stateOf(baseTodoOp()).entities[entityKey('todo', 'todo_1')]!)

    expect(item).toMatchObject({
      id: 'todo_1',
      listId: 'list_default',
      text: '买牛奶',
      done: false,
      order: 1_000,
      createdAt: 1_000,
    })
    expect(item?.group).toBeUndefined()
    expect(item?.due).toBeUndefined()
    expect(item?.deletedAt).toBeUndefined()
  })

  it('calendar 实体只投影空间可见的日期标题', () => {
    const state = stateOf(
      op('cal-base', 'calendar', 'cal_1', {
        date: fv('2026-12-20', 1, 1_000, 'dev-a'),
        title: fv('交作业', 1, 1_000, 'dev-a'),
        allDay: fv(true, 1, 1_000, 'dev-a'),
        visibility: fv('space', 1, 1_000, 'dev-a'),
        createdAt: fv(1_000, 1, 1_000, 'dev-a'),
      }),
    )
    const event = projectCalendarEvent(state.entities[entityKey('calendar', 'cal_1')]!)

    expect(event).toMatchObject({ date: '2026-12-20', title: '交作业', allDay: true, visibility: 'space' })
  })

  it('本地 diff 只包含真正变化的字段', () => {
    const current = todoItem()
    const toggled = changedTodoFields(current, { ...current, done: true, updatedAt: 2_000 })
    const edited = changedTodoFields(current, { ...current, text: '买面包' })
    const removed = changedTodoFields(current, { ...current, deletedAt: 2_000 })

    expect(toggled).toEqual({ done: true })
    expect(edited).toEqual({ text: '买面包' })
    expect(removed).toEqual({ deleted: true })
  })

  it('makeSyncOp 用同一 lamport 给本次改动的字段打戳', () => {
    const state = stateOf(baseTodoOp())
    const result = makeSyncOp({
      state,
      domain: 'todo',
      entityId: 'todo_1',
      changed: { text: '买面包', done: true },
      actorId: 'dev-a',
      now: 5_000,
      opId: 'op-1',
    })

    expect(result?.op.fields.text).toEqual({ l: 2, t: 5_000, a: 'dev-a', v: '买面包' })
    expect(result?.op.fields.done?.l).toBe(2)
    expect(result?.state.lamport).toBe(2)
  })
})

describe('本地旧数据接入', () => {
  it('bootstrap 用原 updatedAt 作为初始戳，不改写历史', () => {
    const state = bootstrapSyncState([todoItem({ updatedAt: 4_200, actorId: 'dev-old' })], [])
    const entity = state.entities[entityKey('todo', 'todo_1')]!

    expect(entity.fields.text).toMatchObject({ l: 0, t: 4_200, a: 'dev-old', v: '买牛奶' })
    expect(projectTodo(entity)?.updatedAt).toBe(4_200)
  })
})

describe('快照合并', () => {
  it('本地胜出字段进入回推，对端数据也保留', () => {
    const remote = stateOf(baseTodoOp('todo_1'))
    const local = applySyncOp(remote, op('op-local', 'todo', 'todo_1', { text: fv('本地新文案', 3, 3_000, 'dev-a') }))

    const merged = mergeSyncStates(local, remote)

    expect(merged.push).toHaveLength(1)
    expect(merged.push[0]?.fields.text?.v).toBe('本地新文案')
    expect(projectTodo(merged.state.entities[entityKey('todo', 'todo_1')]!)?.text).toBe('本地新文案')
  })

  it('本地独有实体在合并时整体回推', () => {
    const remote = stateOf(baseTodoOp('todo_1'))
    const local = applySyncOp(remote, op('op-new', 'todo', 'todo_2', { text: fv('只在本机', 2, 2_000, 'dev-a'), listId: fv('list_default', 2, 2_000, 'dev-a') }))

    const merged = mergeSyncStates(local, remote)

    expect(merged.push.some((item) => item.entityId === 'todo_2')).toBe(true)
    expect(merged.state.entities[entityKey('todo', 'todo_2')]).toBeDefined()
  })

  it('两侧一致时不产生回推，避免重连风暴', () => {
    const state = stateOf(baseTodoOp())
    const merged = mergeSyncStates(state, state)

    expect(merged.push).toHaveLength(0)
  })

  it('相同戳不同值时按值决胜，两端结果一致', () => {
    const base = stateOf(baseTodoOp())
    const left = applySyncOp(base, op('op-a', 'todo', 'todo_1', { text: fv('A', 2, 2_000, 'dev-a') }))
    const right = applySyncOp(base, op('op-b', 'todo', 'todo_1', { text: fv('B', 2, 2_000, 'dev-a') }))

    const leftMerge = mergeSyncStates(left, right)
    const rightMerge = mergeSyncStates(right, left)

    const a = projectTodo(leftMerge.state.entities[entityKey('todo', 'todo_1')]!)?.text
    const b = projectTodo(rightMerge.state.entities[entityKey('todo', 'todo_1')]!)?.text
    expect(a).toBe(b)
  })
})

describe('字段戳比较', () => {
  it('lamport 主序、时刻次序、actor 决胜', () => {
    const a: FieldStamp = { l: 1, t: 9_000, a: 'z' }
    const b: FieldStamp = { l: 2, t: 1_000, a: 'a' }
    expect(compareField({ ...a, v: 'x' }, { ...b, v: 'y' })).toBeLessThan(0)
  })
})
