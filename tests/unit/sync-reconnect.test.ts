import { describe, expect, it } from 'vitest'
import {
  applySyncOp,
  applySyncOps,
  emptySyncState,
  entityKey,
  mergeSyncStates,
  projectTodo,
} from '../../src/core/sync'
import type { FieldMap, SyncFieldValue, SyncOp, SyncState } from '../../src/core/sync'

function fv(value: SyncFieldValue, l: number, t: number, a: string) {
  return { l, t, a, v: value }
}

function op(id: string, entityId: string, fields: FieldMap, domain: SyncOp['domain'] = 'todo'): SyncOp {
  return { id, domain, entityId, fields }
}

function seedState(): SyncState {
  return applySyncOp(
    emptySyncState(),
    op('op-seed', 'todo_1', {
      listId: fv('list_default', 1, 1_000, 'dev-a'),
      text: fv('交电费', 1, 1_000, 'dev-a'),
      done: fv(false, 1, 1_000, 'dev-a'),
      order: fv(1_000, 1, 1_000, 'dev-a'),
      createdAt: fv(1_000, 1, 1_000, 'dev-a'),
    }),
  )
}

function projectTextAndDone(state: SyncState): { text: string; done: boolean } {
  const item = projectTodo(state.entities[entityKey('todo', 'todo_1')]!)
  return { text: item?.text ?? '', done: item?.done ?? false }
}

function converge(left: SyncState, right: SyncState): [SyncState, SyncState] {
  const fromLeft = mergeSyncStates(left, right)
  const fromRight = mergeSyncStates(right, left)

  // 双方各自应用对端回推，模拟重连后的双向补发。
  return [
    applySyncOps(fromLeft.state, fromRight.push),
    applySyncOps(fromRight.state, fromLeft.push),
  ]
}

describe('离线改动重连合并', () => {
  it('两端离线各改不同字段，重连后一致且不丢数据', () => {
    const base = seedState()
    const deviceA = applySyncOp(base, op('op-a', 'todo_1', { text: fv('交水费', 2, 2_000, 'dev-a') }))
    const deviceB = applySyncOp(base, op('op-b', 'todo_1', { done: fv(true, 2, 2_500, 'dev-b') }))

    const [afterA, afterB] = converge(deviceA, deviceB)

    expect(projectTextAndDone(afterA)).toEqual({ text: '交水费', done: true })
    expect(projectTextAndDone(afterB)).toEqual(projectTextAndDone(afterA))
  })

  it('离线新建的条目在重连时补发到对端', () => {
    const base = seedState()
    const deviceA = applySyncOp(
      base,
      op('op-new', 'todo_2', {
        listId: fv('list_default', 2, 2_000, 'dev-a'),
        text: fv('离线新增', 2, 2_000, 'dev-a'),
        done: fv(false, 2, 2_000, 'dev-a'),
        order: fv(2_000, 2, 2_000, 'dev-a'),
        createdAt: fv(2_000, 2, 2_000, 'dev-a'),
      }),
    )
    const deviceB = base

    const [afterA, afterB] = converge(deviceA, deviceB)

    expect(projectTodo(afterB.entities[entityKey('todo', 'todo_2')]!)?.text).toBe('离线新增')
    expect(projectTodo(afterA.entities[entityKey('todo', 'todo_2')]!)?.text).toBe('离线新增')
  })

  it('重复补发同一批 op 不会产生重复条目或重复生效', () => {
    const base = seedState()
    const offline = op('op-a', 'todo_1', { text: fv('离线改', 2, 2_000, 'dev-a') })
    const deviceA = applySyncOp(base, offline)

    const replayed = applySyncOps(deviceA, [offline, offline, offline])

    expect(replayed).toBe(deviceA)
    expect(Object.keys(replayed.entities)).toHaveLength(1)
    expect(replayed.seen.filter((id) => id === 'op-a')).toHaveLength(1)
  })

  it('op 以任意顺序到达都收敛到同一状态', () => {
    const base = seedState()
    const ops = [
      op('op-1', 'todo_1', { text: fv('甲', 2, 2_000, 'dev-a') }),
      op('op-2', 'todo_1', { done: fv(true, 3, 3_000, 'dev-b') }),
      op('op-3', 'todo_1', { text: fv('乙', 4, 4_000, 'dev-c') }),
      op('op-4', 'todo_1', { deleted: fv(true, 5, 5_000, 'dev-d') }),
    ]

    const forward = applySyncOps(base, ops)
    const backward = applySyncOps(base, [...ops].reverse())
    const shuffled = applySyncOps(base, [ops[2]!, ops[0]!, ops[3]!, ops[1]!])

    expect(projectTextAndDone(forward)).toEqual(projectTextAndDone(backward))
    expect(projectTextAndDone(forward)).toEqual(projectTextAndDone(shuffled))
    expect(forward.entities[entityKey('todo', 'todo_1')]?.fields.text?.v).toBe('乙')
  })

  it('一端删除、另一端离线改文案：重连后删除状态保留且文案取新', () => {
    const base = seedState()
    const deviceA = applySyncOp(base, op('op-del', 'todo_1', { deleted: fv(true, 2, 2_000, 'dev-a') }))
    const deviceB = applySyncOp(base, op('op-edit', 'todo_1', { text: fv('重连后文案', 3, 3_000, 'dev-b') }))

    const [afterA, afterB] = converge(deviceA, deviceB)
    const item = projectTodo(afterA.entities[entityKey('todo', 'todo_1')]!)

    expect(item?.deletedAt).toBe(2_000)
    expect(item?.text).toBe('重连后文案')
    expect(projectTodo(afterB.entities[entityKey('todo', 'todo_1')]!)).toEqual(item)
  })
})

describe('屏幕文档同步（D066）', () => {
  function docOp(id: string, json: string, l: number, a = 'dev-a'): SyncOp {
    return op(id, 'dorm-301', { json: fv(json, l, l * 1_000, a) }, 'doc')
  }

  it('整份文档按 lamport LWW：后应用的一版胜出', () => {
    const base = emptySyncState()
    const deviceA = applySyncOp(base, docOp('doc-a', '{"id":"a"}', 2))
    const deviceB = applySyncOp(base, docOp('doc-b', '{"id":"b"}', 3))

    const [afterA, afterB] = converge(deviceA, deviceB)

    expect(afterA.entities[entityKey('doc', 'dorm-301')]?.fields.json?.v).toBe('{"id":"b"}')
    expect(afterB.entities[entityKey('doc', 'dorm-301')]?.fields.json?.v).toBe('{"id":"b"}')
  })

  it('重复收到同一条 doc op 幂等，不重复写入', () => {
    const applied = applySyncOp(emptySyncState(), docOp('doc-a', '{"id":"a"}', 2))

    expect(applySyncOp(applied, docOp('doc-a', '{"id":"a"}', 2))).toBe(applied)
  })
})
