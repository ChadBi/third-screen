import { beforeEach, describe, expect, it } from 'vitest'
import { buildPresetDoc } from '../../src/core/layout/presets'
import { canMoveBlock, findBlockPlacement, orderedBlockRefs } from '../../src/core/layout/edit'
import type { ScreenDoc } from '../../src/core/spec/types'
import {
  addBlock,
  deleteBlock,
  moveBlock,
  moveToRegion,
  setBlockSize,
  updateBlockProps,
} from '../../src/core/editor/ops'
import { applyPatch, createPatch } from '../../src/core/editor/patch'
import { useEditorStore } from '../../src/stores/editorStore'

function classic(): ScreenDoc {
  return buildPresetDoc('classic', { now: 1_000 })
}

function split(): ScreenDoc {
  return buildPresetDoc('split', { now: 1_000 })
}

function textOf(doc: ScreenDoc, id = 'b-note'): string {
  return String(doc.blocks.find((block) => block.id === id)?.props.text ?? '')
}

function expectOk<T extends { ok: boolean }>(result: T): asserts result is T & { ok: true } {
  expect(result.ok, result.ok ? '' : (result as unknown as { error: string }).error).toBe(true)
}

describe('编辑器组件操作', () => {
  it('添加组件插到选中块之后，默认 md 尺寸', () => {
    const doc = classic()
    const result = addBlock(doc, 'chat-wall', 'b-note')
    expectOk(result)
    expect(result.blockId).toBeDefined()
    const refs = orderedBlockRefs(result.doc.layout)
    const index = refs.indexOf(result.blockId ?? '')
    expect(index).toBe(refs.indexOf('b-note') + 1)
    expect(result.doc.blocks.find((block) => block.id === result.blockId)?.size).toBe('md')
  })

  it('成本预算由 validateDoc 兜底：两个 photo-wall 被拒绝', () => {
    const first = addBlock(classic(), 'photo-wall', null)
    expectOk(first)
    const second = addBlock(first.doc, 'photo-wall', null)
    expect(second.ok).toBe(false)
    if (!second.ok) expect(second.error).toContain('重成本')
  })

  it('至少保留一个组件，删除最后一个被拒绝', () => {
    let doc = classic()
    while (doc.blocks.length > 1) {
      const id = doc.blocks[0]?.id
      if (!id) break
      const next = deleteBlock(doc, id)
      expectOk(next)
      doc = next.doc
    }
    expect(doc.blocks).toHaveLength(1)
    const rejected = deleteBlock(doc, doc.blocks[0]!.id)
    expect(rejected.ok).toBe(false)
    if (!rejected.ok) expect(rejected.error).toContain('至少')
  })

  it('上移下移只换同容器顺序，到顶/到底按钮禁用', () => {
    const doc = classic()
    expect(canMoveBlock(doc.layout, 'b-presence', -1)).toBe(false)
    expect(canMoveBlock(doc.layout, 'b-presence', 1)).toBe(true)

    const moved = moveBlock(doc, 'b-note', -1)
    expectOk(moved)
    const refs = orderedBlockRefs(moved.doc.layout)
    expect(refs.indexOf('b-note')).toBeLessThan(refs.indexOf('b-presence'))
    expect(canMoveBlock(moved.doc.layout, 'b-note', -1)).toBe(false)
  })

  it('移到允许的分区成功，不允许的分区与 hero 组合被拒绝', () => {
    const doc = split()
    const moved = moveToRegion(doc, 'b-note', 'aside')
    expectOk(moved)
    expect(moved.doc.blocks).toHaveLength(doc.blocks.length)

    const hero = setBlockSize(moved.doc, 'b-note', 'hero')
    expect(hero.ok).toBe(false)
    if (!hero.ok) expect(hero.error).toContain('主区域')

    const rejected = moveToRegion(doc, 'b-list', 'header')
    expect(rejected.ok).toBe(false)
  })

  it('尺寸四档与 props 校验复用 manifest', () => {
    const doc = classic()
    const large = setBlockSize(doc, 'b-note', 'sm')
    expectOk(large)
    expect(large.doc.blocks.find((block) => block.id === 'b-note')?.size).toBe('sm')

    const hero = setBlockSize(large.doc, 'b-note', 'hero')
    expectOk(hero)

    const invalid = updateBlockProps(doc, 'b-note', { text: 'x'.repeat(200) })
    expect(invalid.ok).toBe(false)
    const valid = updateBlockProps(doc, 'b-note', { text: '晚安' })
    expectOk(valid)
    expect(textOf(valid.doc)).toBe('晚安')
  })

  it('未声明 hero 的组件不能选 hero', () => {
    const added = addBlock(classic(), 'voice-note', null)
    expectOk(added)
    const rejected = setBlockSize(added.doc, added.blockId ?? '', 'hero')
    expect(rejected.ok).toBe(false)
  })

  it('在侧栏选中块后添加的新组件也落在侧栏', () => {
    const doc = split()
    const result = addBlock(doc, 'note', 'b-clock')
    expectOk(result)
    const placement = findBlockPlacement(result.doc.layout, result.blockId ?? '')
    expect(placement?.role).toBe('aside')
  })

  it('选中块分区不支持时退回主区域，不插进顶栏', () => {
    const result = addBlock(classic(), 'drawing', 'b-clock')
    expectOk(result)
    const placement = findBlockPlacement(result.doc.layout, result.blockId ?? '')
    expect(placement?.role).toBe('main')
  })
})

describe('编辑器补丁：结构 / 字段 / 冲突', () => {
  it('改 props 的补丁可正向应用与撤销', () => {
    const before = classic()
    const changed = updateBlockProps(before, 'b-note', { text: '晚安' })
    expectOk(changed)
    const patch = createPatch('改文案', before, changed.doc)
    expect(patch).not.toBeNull()

    const redone = applyPatch(before, patch!, 1)
    expect(redone.skipped).toEqual([])
    expect(textOf(redone.doc)).toBe('晚安')

    const undone = applyPatch(changed.doc, patch!, -1)
    expect(textOf(undone.doc)).toBe('今晚谁最后一个走？记得关窗')
  })

  it('添加 / 删除 / 上移 / 尺寸 / 文档字段都能撤销', () => {
    const cases: ScreenDoc[] = []
    const before = classic()

    const added = addBlock(before, 'chat-wall', 'b-note')
    expectOk(added)
    cases.push(added.doc)

    const removed = deleteBlock(before, 'b-ticker')
    expectOk(removed)
    cases.push(removed.doc)

    const moved = moveBlock(before, 'b-note', -1)
    expectOk(moved)
    cases.push(moved.doc)

    const sized = setBlockSize(before, 'b-note', 'md')
    expectOk(sized)
    cases.push(sized.doc)

    cases.push({ ...before, theme: { id: 'home-warm' }, density: 'compact', fontScale: 1.15 })

    for (const after of cases) {
      const patch = createPatch('op', before, after)
      expect(patch, JSON.stringify(after.meta)).not.toBeNull()
      const redone = applyPatch(before, patch!, 1)
      expect(redone.doc.blocks.map((block) => block.id)).toEqual(after.blocks.map((block) => block.id))
      expect(orderedBlockRefs(redone.doc.layout)).toEqual(orderedBlockRefs(after.layout))
      expect(redone.doc.theme).toEqual(after.theme)
      expect(redone.doc.density).toBe(after.density)

      const undone = applyPatch(after, patch!, -1)
      expect(undone.doc.blocks.map((block) => block.id)).toEqual(before.blocks.map((block) => block.id))
      expect(orderedBlockRefs(undone.doc.layout)).toEqual(orderedBlockRefs(before.layout))
      expect(undone.doc.theme).toEqual(before.theme)
    }
  })

  it('没有改动时不产生补丁', () => {
    const doc = classic()
    expect(createPatch('无变化', doc, JSON.parse(JSON.stringify(doc)) as ScreenDoc)).toBeNull()
  })

  it('远程改过的字段在撤销时跳过并提示，不覆盖别人的值', () => {
    const before = classic()
    const changed = updateBlockProps(before, 'b-note', { text: '我的版本' })
    expectOk(changed)
    const patch = createPatch('改文案', before, changed.doc)!

    const remote: ScreenDoc = {
      ...changed.doc,
      blocks: changed.doc.blocks.map((block) =>
        block.id === 'b-note' ? { ...block, props: { ...block.props, text: '别人改的' } } : block,
      ),
    }

    const result = applyPatch(remote, patch, -1)
    expect(result.skipped).toContain('b-note')
    expect(textOf(result.doc)).toBe('别人改的')
  })
})

describe('editorStore 撤销 / 重做 20 步', () => {
  beforeEach(() => {
    useEditorStore.getState().reset()
    useEditorStore.getState().begin(classic())
  })

  it('连续编辑最多保留 20 步，撤销后重做恢复', () => {
    const store = useEditorStore.getState()
    let doc = store.draft!
    for (let index = 0; index < 25; index += 1) {
      const next = updateBlockProps(doc, 'b-note', { text: `第 ${index} 句` })
      expectOk(next)
      expect(useEditorStore.getState().apply(`编辑 ${index}`, next.doc)).toBe(true)
      doc = useEditorStore.getState().draft!
    }
    expect(useEditorStore.getState().undoStack).toHaveLength(20)
    expect(textOf(doc)).toBe('第 24 句')

    for (let index = 0; index < 20; index += 1) {
      expect(useEditorStore.getState().undo()).toBe(true)
    }
    expect(useEditorStore.getState().undo()).toBe(false)
    expect(textOf(useEditorStore.getState().draft!)).toBe('第 4 句')

    expect(useEditorStore.getState().redo()).toBe(true)
    expect(textOf(useEditorStore.getState().draft!)).toBe('第 5 句')
  })

  it('新编辑清空重做栈', () => {
    const store = useEditorStore.getState()
    const first = updateBlockProps(store.draft!, 'b-note', { text: '第一版' })
    expectOk(first)
    useEditorStore.getState().apply('第一版', first.doc)
    useEditorStore.getState().undo()
    expect(useEditorStore.getState().redoStack).toHaveLength(1)

    const next = updateBlockProps(useEditorStore.getState().draft!, 'b-note', { text: '第二版' })
    expectOk(next)
    useEditorStore.getState().apply('第二版', next.doc)
    expect(useEditorStore.getState().redoStack).toHaveLength(0)
  })

  it('连续输入同一字段 800ms 内合并为一步', () => {
    const store = useEditorStore.getState()
    const first = updateBlockProps(store.draft!, 'b-note', { text: '你' })
    expectOk(first)
    useEditorStore.getState().apply('改文案', first.doc, 'props:b-note:text')
    const second = updateBlockProps(useEditorStore.getState().draft!, 'b-note', { text: '你好' })
    expectOk(second)
    useEditorStore.getState().apply('改文案', second.doc, 'props:b-note:text')

    expect(useEditorStore.getState().undoStack).toHaveLength(1)
    useEditorStore.getState().undo()
    expect(textOf(useEditorStore.getState().draft!)).toBe('今晚谁最后一个走？记得关窗')
  })

  it('放弃修改回到基准文档并清空历史', () => {
    const store = useEditorStore.getState()
    const next = updateBlockProps(store.draft!, 'b-note', { text: '临时' })
    expectOk(next)
    useEditorStore.getState().apply('临时', next.doc)
    useEditorStore.getState().discard()

    expect(textOf(useEditorStore.getState().draft!)).toBe('今晚谁最后一个走？记得关窗')
    expect(useEditorStore.getState().undoStack).toHaveLength(0)
  })
})
