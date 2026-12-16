import { describe, expect, it } from 'vitest'
import {
  describeLocalSpaceReset,
  parseLocalSpaceDoc,
  parseLocalSpaceSnapshot,
} from '../../src/core/localSpace'

/**
 * 走查 P0：入口必须在重建本机空间前认出「已有空间」。
 * 这两个解析器是唯一判据，坏了就会静默清空用户内容。
 */
describe('本机空间识别', () => {
  it('从快照里读出空间名、组件数与事件数', () => {
    const raw = JSON.stringify({
      version: 1,
      space: { id: 'dorm-301', name: '玄关屏' },
      spec: { blocks: [{ id: 'a' }, { id: 'b' }] },
      events: [{ id: 'e1' }],
    })

    expect(parseLocalSpaceSnapshot(raw)).toEqual({ name: '玄关屏', blocks: 2, events: 1 })
  })

  it('快照缺字段或不是 JSON 时返回 null，不误判为已有空间', () => {
    expect(parseLocalSpaceSnapshot(null)).toBeNull()
    expect(parseLocalSpaceSnapshot('not json')).toBeNull()
    expect(parseLocalSpaceSnapshot(JSON.stringify({ version: 1 }))).toBeNull()
    expect(parseLocalSpaceSnapshot(JSON.stringify({ space: { id: '' } }))).toBeNull()
    expect(parseLocalSpaceSnapshot(JSON.stringify({ space: { id: 'x' } }))).toEqual({
      name: '本机空间',
      blocks: 0,
      events: 0,
    })
  })

  it('快照缺失但屏文档还在时仍算已有空间', () => {
    const raw = JSON.stringify({
      version: '2.0',
      title: '我的屏',
      blocks: [{ id: 'b1_clock' }],
    })

    expect(parseLocalSpaceDoc(raw)).toEqual({ name: '我的屏', blocks: 1, events: 0 })
    expect(parseLocalSpaceDoc(null)).toBeNull()
    expect(parseLocalSpaceDoc(JSON.stringify({ blocks: [] }))).toBeNull()
  })

  it('确认文案写清楚会被清掉的东西', () => {
    expect(describeLocalSpaceReset({ name: '玄关屏', blocks: 3, events: 2 })).toBe(
      '这台手机只有一个本机空间，继续会重建「玄关屏」：屏上 3 个组件与 2 条留言会被清空，撤销不了。',
    )
    expect(describeLocalSpaceReset({ name: '我的空间', blocks: 1, events: 0 })).toBe(
      '这台手机只有一个本机空间，继续会重建「我的空间」：屏上 1 个组件会被清空，撤销不了。',
    )
    expect(describeLocalSpaceReset({ name: '空空间', blocks: 0, events: 0 })).toBe(
      '这台手机只有一个本机空间，继续会重建「空空间」：空间名与外观会重置，撤销不了。',
    )
  })
})
