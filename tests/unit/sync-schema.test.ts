import { describe, expect, it } from 'vitest'
import {
  normalizeSyncState,
  parseSyncOps,
  syncOpSchema,
} from '../../src/core/sync'

const stamp = { l: 1, t: 1_000, a: 'dev-a' }

function todoOp(fields: Record<string, unknown>) {
  return { id: 'op-1', domain: 'todo', entityId: 'todo_1', fields }
}

function value(v: unknown) {
  return { ...stamp, v }
}

describe('同步 payload schema', () => {
  it('接受合法的 todo / calendar op', () => {
    expect(
      syncOpSchema.safeParse(
        todoOp({
          text: value('买牛奶'),
          done: value(false),
          due: value('2026-12-20'),
          listId: value('list_default'),
        }),
      ).success,
    ).toBe(true)

    expect(
      syncOpSchema.safeParse({
        id: 'op-2',
        domain: 'calendar',
        entityId: 'cal_1',
        fields: {
          date: value('2026-12-20'),
          title: value('交作业'),
          allDay: value(true),
          visibility: value('space'),
          createdAt: value(1_000),
        },
      }).success,
    ).toBe(true)
  })

  it('拒绝借 todo 通道同步私人正文', () => {
    expect(syncOpSchema.safeParse(todoOp({ body: value('记事本正文') })).success).toBe(false)
    expect(
      syncOpSchema.safeParse({
        id: 'op-3',
        domain: 'notebook',
        entityId: 'nb_1',
        fields: { text: value('正文') },
      }).success,
    ).toBe(false)
    expect(
      syncOpSchema.safeParse({
        id: 'op-4',
        domain: 'album',
        entityId: 'album_1',
        fields: { text: value('照片') },
      }).success,
    ).toBe(false)
  })

  it('拒绝 private 日历事件上云', () => {
    expect(
      syncOpSchema.safeParse({
        id: 'op-5',
        domain: 'calendar',
        entityId: 'cal_1',
        fields: { visibility: value('private') },
      }).success,
    ).toBe(false)
  })

  it('doc 域只接受一份合法文档 JSON', () => {
    const doc = { version: '2.0', id: 'scr_1', blocks: [] }
    const docOp = (fields: Record<string, unknown>) => ({
      id: 'op-doc',
      domain: 'doc',
      entityId: 'dorm-301',
      fields,
    })

    expect(syncOpSchema.safeParse(docOp({ json: value(JSON.stringify(doc)) })).success).toBe(true)
    // 其它字段不能借 doc 通道同步
    expect(syncOpSchema.safeParse(docOp({ text: value('正文') })).success).toBe(false)
    // 非法 JSON / 非对象都不收
    expect(syncOpSchema.safeParse(docOp({ json: value('{oops') })).success).toBe(false)
    expect(syncOpSchema.safeParse(docOp({ json: value('[1,2]') })).success).toBe(false)
    expect(syncOpSchema.safeParse(docOp({ json: value('x'.repeat(25 * 1024)) })).success).toBe(false)
  })

  it('拒绝超长文本、非法日期与错误类型', () => {
    expect(syncOpSchema.safeParse(todoOp({ text: value('x'.repeat(41)) })).success).toBe(false)
    expect(syncOpSchema.safeParse(todoOp({ due: value('2026/12/20') })).success).toBe(false)
    expect(syncOpSchema.safeParse(todoOp({ done: value('yes') })).success).toBe(false)
    expect(syncOpSchema.safeParse(todoOp({ order: value(-1) })).success).toBe(false)
  })

  it('拒绝空字段、过多字段与非法实体 id', () => {
    expect(syncOpSchema.safeParse(todoOp({})).success).toBe(false)
    expect(
      syncOpSchema.safeParse(
        todoOp(
          Object.fromEntries(
            Array.from({ length: 17 }, (_, index) => [`k${index}`, value('x')]),
          ),
        ),
      ).success,
    ).toBe(false)
    expect(
      syncOpSchema.safeParse({
        ...todoOp({ text: value('ok') }),
        entityId: '../etc/passwd',
      }).success,
    ).toBe(false)
  })

  it('整帧解析：任意一条不合法即拒绝', () => {
    const good = todoOp({ text: value('ok') })
    const bad = todoOp({ visibility: value('private') })

    expect(parseSyncOps([good])).toHaveLength(1)
    expect(parseSyncOps([good, bad])).toBeNull()
    expect(parseSyncOps([])).toBeNull()
    expect(parseSyncOps('nope')).toBeNull()
    expect(parseSyncOps(Array.from({ length: 101 }, (_, index) => ({ ...good, id: `op-${index}` })))).toBeNull()
  })

  it('快照 sync 状态异常时回退空状态', () => {
    const fallback = normalizeSyncState({ lamport: 'bad' })
    expect(fallback.lamport).toBe(0)
    expect(fallback.entities).toEqual({})

    const ok = normalizeSyncState({
      lamport: 2,
      entities: {
        'todo:todo_1': { domain: 'todo', id: 'todo_1', fields: { text: value('ok') } },
      },
      seen: ['op-1'],
    })
    expect(ok.lamport).toBe(2)
    expect(Object.keys(ok.entities)).toHaveLength(1)
  })
})
