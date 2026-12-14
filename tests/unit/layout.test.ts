import { describe, expect, it } from 'vitest'
import {
  breakpointFor,
  collectHiddenRefs,
  gridSpans,
  resolveBlockSize,
  resolveColumns,
  resolveGap,
} from '../../src/core/layout/resolve'
import { validateLayout } from '../../src/core/layout/validate'
import { buildPresetDoc, LAYOUT_PRESETS } from '../../src/core/layout/presets'
import type { BlockInstance, GridNode, LayoutNode } from '../../src/core/spec/types'
import { validateDoc } from '../../src/core/spec/validate'

function block(id: string, widget: string, props: Record<string, string> = {}): BlockInstance {
  return { id, widget, widgetVersion: 2, props, visibility: 'space' }
}

describe('12 列栅格口径', () => {
  it('整除列数直接等分', () => {
    expect(gridSpans(2, 4)).toEqual([6, 6, 6, 6])
    expect(gridSpans(3, 3)).toEqual([4, 4, 4])
    expect(gridSpans(4, 4)).toEqual([3, 3, 3, 3])
  })

  it('5 列按 3/3/2/2/2 分满 12 格', () => {
    const spans = gridSpans(5, 5)
    expect(spans).toEqual([3, 3, 2, 2, 2])
    expect(spans.reduce((sum, span) => sum + span, 0)).toBe(12)
  })

  it('子项超过列数时按列循环', () => {
    expect(gridSpans(2, 5)).toEqual([6, 6, 6, 6, 6])
  })
})

describe('容器断点与低端降级', () => {
  it('按容器宽度取断点', () => {
    expect(breakpointFor(360)).toBe('base')
    expect(breakpointFor(420)).toBe('sm')
    expect(breakpointFor(720)).toBe('md')
    expect(breakpointFor(1024)).toBe('lg')
  })

  it('响应式覆盖按断点累积，低配强制单列', () => {
    const grid: GridNode = {
      type: 'grid',
      columns: 3,
      responsive: { sm: { columns: 2 }, md: { columns: 2 }, lowTier: { columns: 1 } },
      children: [],
    }
    expect(resolveColumns(grid, { width: 400, perfTier: 'high' })).toBe(3)
    expect(resolveColumns(grid, { width: 500, perfTier: 'high' })).toBe(2)
    expect(resolveColumns(grid, { width: 1200, perfTier: 'high' })).toBe(2)
    expect(resolveColumns(grid, { width: 1200, perfTier: 'low' })).toBe(1)
  })

  it('低配隐藏次要块、按断点缩小尺寸', () => {
    const layout: LayoutNode = {
      type: 'region',
      role: 'main',
      children: [
        {
          type: 'stack',
          direction: 'column',
          responsive: { lowTier: { hide: ['b-hidden'] } },
          children: [
            { type: 'block', ref: 'b-hidden' },
            { type: 'block', ref: 'b-keep', size: 'lg' },
          ],
        },
      ],
    }

    const hidden = collectHiddenRefs(layout, { width: 800, perfTier: 'low' })
    expect(hidden.has('b-hidden')).toBe(true)
    expect(hidden.has('b-keep')).toBe(false)

    const sized = { size: 'lg' as const, responsive: { sm: { size: 'sm' as const } } }
    expect(resolveBlockSize(sized, { width: 500, perfTier: 'high' })).toBe('sm')
    expect(resolveBlockSize(sized, { width: 360, perfTier: 'high' })).toBe('lg')
  })

  it('间距覆盖生效', () => {
    const stack: LayoutNode = {
      type: 'stack',
      direction: 'column',
      gap: 'sm',
      responsive: { md: { gap: 'xl' } },
      children: [],
    }
    if (stack.type !== 'stack') throw new Error('期望 stack')
    expect(resolveGap(stack, { width: 500, perfTier: 'high' })).toBe('sm')
    expect(resolveGap(stack, { width: 800, perfTier: 'high' })).toBe('xl')
  })
})

describe('布局约束（L4）', () => {
  it('五套预设都能通过完整校验', () => {
    for (const preset of LAYOUT_PRESETS) {
      const result = validateDoc(buildPresetDoc(preset.id, { now: 1 }), { origin: 'manual' })
      expect(result.ok, preset.id).toBe(true)
    }
  })

  it('main region 必须恰好一个', () => {
    const layout: LayoutNode = {
      type: 'stack',
      direction: 'column',
      children: [
        { type: 'region', role: 'header', children: [] },
        { type: 'region', role: 'main', children: [{ type: 'block', ref: 'a' }] },
        { type: 'region', role: 'main', children: [{ type: 'block', ref: 'b' }] },
      ],
    }
    const issues = validateLayout(layout, [block('a', 'note'), block('b', 'note')])
    expect(issues.some((issue) => issue.message.includes('main region'))).toBe(true)
  })

  it('区域不允许嵌套', () => {
    const layout: LayoutNode = {
      type: 'region',
      role: 'main',
      children: [{ type: 'region', role: 'aside', children: [{ type: 'block', ref: 'a' }] }],
    }
    const issues = validateLayout(layout, [block('a', 'note')])
    expect(issues.some((issue) => issue.message.includes('region 不允许嵌套'))).toBe(true)
  })

  it('嵌套深度超过 6 层会报错', () => {
    let nested: LayoutNode = { type: 'block', ref: 'a' }
    for (let index = 0; index < 7; index += 1) {
      nested = { type: 'stack', direction: 'column', children: [nested] }
    }
    const layout: LayoutNode = { type: 'region', role: 'main', children: [nested] }
    const issues = validateLayout(layout, [block('a', 'note')])
    expect(issues.some((issue) => issue.message.includes('布局嵌套'))).toBe(true)
  })

  it('引用不存在的块与未被引用的块都会报错', () => {
    const layout: LayoutNode = {
      type: 'region',
      role: 'main',
      children: [{ type: 'block', ref: 'ghost' }],
    }
    const issues = validateLayout(layout, [block('orphan', 'note')])
    expect(issues.some((issue) => issue.message.includes('不存在的块'))).toBe(true)
    expect(issues.some((issue) => issue.message.includes('没有被布局引用'))).toBe(true)
  })

  it('成本预算：两个重成本组件被拒绝', () => {
    const layout: LayoutNode = {
      type: 'region',
      role: 'main',
      children: [
        {
          type: 'stack',
          direction: 'column',
          children: [
            { type: 'block', ref: 'a' },
            { type: 'block', ref: 'b' },
          ],
        },
      ],
    }
    const issues = validateLayout(layout, [
      block('a', 'image', { src: 'https://example.com/a.jpg' }),
      block('b', 'image', { src: 'https://example.com/b.jpg' }),
    ])
    expect(issues.some((issue) => issue.message.includes('重成本'))).toBe(true)
  })
})
