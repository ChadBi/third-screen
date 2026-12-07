import { describe, expect, it } from 'vitest'
import { SLOT_LIMITS, safeValidateScreenSpec, validateScreenSpec } from '../../src/core/schema'
import type { ScreenSpec } from '../../src/core/model'
import { createSeedSpec } from '../../src/data/seed'

function createSpec(): ScreenSpec {
  return createSeedSpec()
}

describe('ScreenSpec 校验', () => {
  it('接受默认 seed 布局', () => {
    expect(() => validateScreenSpec(createSpec())).not.toThrow()
  })

  it('拒绝未知组件类型', () => {
    const spec = createSpec()
    const widget = spec.slots.header[0] as unknown as { type: string }
    widget.type = 'hologram'

    expect(safeValidateScreenSpec(spec).ok).toBe(false)
  })

  it('拒绝超过槽位数量上限的组件', () => {
    const spec = createSpec()
    const base = spec.slots.main[0]

    while (spec.slots.main.length <= SLOT_LIMITS.main) {
      spec.slots.main.push({ ...base, id: `copy-${spec.slots.main.length}` })
    }

    expect(safeValidateScreenSpec(spec).ok).toBe(false)
  })

  it('拒绝过长的 note 文本', () => {
    const spec = createSpec()
    const note = spec.slots.ticker[0]
    note.props.text = '这是一条明显超过二十四个字的留言内容用来测试截断规则'.repeat(2)

    expect(safeValidateScreenSpec(spec).ok).toBe(false)
  })

  it('拒绝组件槽位与所在槽不一致', () => {
    const spec = createSpec()
    spec.slots.header[0].slot = 'main'

    expect(safeValidateScreenSpec(spec).ok).toBe(false)
  })

  it('拒绝与背景对比度不足的强调色', () => {
    const spec = createSpec()
    spec.theme.accent = '#0B0E13'

    expect(() => validateScreenSpec(spec)).toThrow(/对比度/)
  })
})
