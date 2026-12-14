import { describe, expect, it } from 'vitest'
import { applyPatch } from '../../src/core/dsl/patch'
import { compileDsl } from '../../src/core/dsl/compile'
import { buildPresetDoc } from '../../src/core/layout/presets'
import { migrateScreenSpec } from '../../src/core/spec/migrate'
import { validateDoc, formatIssue } from '../../src/core/spec/validate'
import { THEMES } from '../../src/core/theme/themes'
import { contrastRatio } from '../../src/core/theme/contrast'
import { createSeedSpec } from '../../src/data/seed'

function layersOf(input: unknown): string[] {
  const result = validateDoc(input, { origin: 'manual' })
  return result.ok ? [] : result.issues.map((issue) => issue.layer)
}

describe('一句话造屏 DSL：确定性编译', () => {
  it('最小输入补齐 id、默认值与布局', () => {
    const result = compileDsl(
      {
        title: '专注',
        blocks: [
          { widget: 'countdown', props: { label: '专注', target: '2026-12-31' } },
          { widget: 'note', props: { text: '先做最重要的一件事' } },
        ],
      },
      { now: 1, id: 'scr_test' },
    )

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatIssue(result.issues[0]))

    expect(result.doc.version).toBe('2.0')
    expect(result.doc.theme.id).toBe('dorm-night')
    expect(result.doc.blocks.map((block) => block.id)).toEqual(['b1_countdown', 'b2_note'])
    expect(result.doc.blocks[0]?.props.style).toBe('normal')
    expect(result.doc.meta).toMatchObject({ source: 'ai', createdAt: 1, updatedAt: 1 })
  })

  it('同一输入与时间戳得到同一份文档', () => {
    const draft = { title: '门牌', blocks: [{ widget: 'note', props: { text: '你好' } }] }
    const first = compileDsl(draft, { now: 1 })
    const second = compileDsl(draft, { now: 1 })
    expect(first).toEqual(second)
  })

  it('缺省 props 用 manifest 默认值补齐', () => {
    const result = compileDsl({ title: '默认值', blocks: [{ widget: 'note' }] }, { now: 1 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.doc.blocks[0]?.props.text).toBe('说一句话，生成今天的屏')
  })

  it('超长文本按角色裁剪并给出 warning', () => {
    const result = compileDsl(
      {
        title: '裁剪',
        blocks: [
          { widget: 'note', props: { text: '主区文案' } },
          { widget: 'note', role: 'ticker', props: { text: '很'.repeat(80) } },
        ],
      },
      { now: 1 },
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return

    const ticker = result.doc.blocks.find((block) => block.id === 'b2_note')
    expect(String(ticker?.props.text).length).toBe(24)
    expect(result.warnings.some((warning) => warning.message.includes('裁剪'))).toBe(true)
  })

  it('非候选强调色回落到主题默认色', () => {
    const result = compileDsl(
      {
        title: '配色',
        theme: { id: 'dorm-night', accent: '#FF00FF' },
        blocks: [{ widget: 'note', props: { text: '你好' } }],
      },
      { now: 1 },
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.doc.theme.accent).toBeUndefined()
    expect(result.warnings.some((warning) => warning.path.includes('accent'))).toBe(true)
  })
})

describe('六层校验', () => {
  it('L2 结构：缺字段与未知字段被拒绝', () => {
    expect(compileDsl({ title: '缺组件' }, { now: 1 }).ok).toBe(false)
    expect(compileDsl({ title: '多余字段', blocks: [], extra: 1 }, { now: 1 }).ok).toBe(false)
    expect(compileDsl({ title: '未知组件', blocks: [{ widget: 'hologram' }] }, { now: 1 }).ok).toBe(false)
  })

  it('L3 组件 props：非法日期落在 props 层', () => {
    const result = compileDsl(
      { title: '坏日期', blocks: [{ widget: 'countdown', props: { label: '倒计时', target: '明天' } }] },
      { now: 1 },
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues.some((issue) => issue.layer === 'props')).toBe(true)
  })

  it('L4 布局：引用不存在的块', () => {
    const result = compileDsl(
      {
        title: '坏布局',
        layout: {
          type: 'region',
          role: 'main',
          children: [{ type: 'stack', direction: 'column', children: [{ type: 'block', ref: 'ghost' }] }],
        },
        blocks: [{ widget: 'note', props: { text: '你好' } }],
      },
      { now: 1 },
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues.some((issue) => issue.layer === 'layout')).toBe(true)
  })

  it('L5 数据：未知数据源与不匹配的数据源', () => {
    const doc = buildPresetDoc('classic', { now: 1 })
    doc.blocks[0] = { ...doc.blocks[0], binding: { source: 'weather' } }
    expect(layersOf(doc)).toContain('data')

    const mismatch = buildPresetDoc('classic', { now: 1 })
    mismatch.blocks[1] = { ...mismatch.blocks[1], binding: { source: 'clock' } }
    expect(layersOf(mismatch)).toContain('data')
  })

  it('L6 主题：未知主题与低对比强调色', () => {
    const unknown = buildPresetDoc('classic', { now: 1 })
    unknown.theme = { id: 'neon' }
    expect(layersOf(unknown)).toContain('theme')

    const lowContrast = buildPresetDoc('classic', { now: 1 })
    lowContrast.theme = { id: 'dorm-night', accent: '#0B0E13' }
    expect(layersOf(lowContrast)).toContain('theme')
  })

  it('L6 策略：AI 不允许 private，通用校验不拦', () => {
    const doc = buildPresetDoc('classic', { now: 1 })
    doc.blocks[0] = { ...doc.blocks[0], visibility: 'private' }

    const manual = validateDoc(doc, { origin: 'manual' })
    expect(manual.ok).toBe(true)

    const ai = validateDoc(doc, { origin: 'ai' })
    expect(ai.ok).toBe(false)
    if (ai.ok) return
    expect(ai.issues.some((issue) => issue.layer === 'policy')).toBe(true)
  })
})

describe('patch 修改', () => {
  it('只改一个 props，其他内容保持不变', () => {
    const base = buildPresetDoc('classic', { now: 1 })
    const result = applyPatch(
      base,
      [{ op: 'replace', path: '/blocks/b-ticker/props/text', value: '新的一句话' }],
      { origin: 'ai', now: 2 },
    )

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatIssue(result.issues[0]))

    const changed = result.doc.blocks.find((block) => block.id === 'b-ticker')
    expect(changed?.props.text).toBe('新的一句话')
    expect(result.doc.blocks.find((block) => block.id === 'b-note')?.props.text).toBe(
      '今晚谁最后一个走？记得关窗',
    )
    expect(result.doc.meta.updatedAt).toBe(2)
  })

  it('拒绝白名单之外的路径', () => {
    const result = applyPatch(buildPresetDoc('classic', { now: 1 }), [
      { op: 'replace', path: '/blocks/b-clock/widget', value: 'image' },
    ])
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0]?.layer).toBe('policy')
  })

  it('patch 应用后仍走完整校验', () => {
    const result = applyPatch(buildPresetDoc('classic', { now: 1 }), [
      { op: 'replace', path: '/blocks/b-clock/props/format', value: 'MM:ss' },
    ])
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues.some((issue) => issue.layer === 'props')).toBe(true)
  })

  it('可以更新主题与移除强调色', () => {
    const base = buildPresetDoc('classic', { now: 1, themeId: 'paper' })
    base.theme = { id: 'paper', accent: '#1D4ED8' }

    const result = applyPatch(base, [
      { op: 'replace', path: '/theme/id', value: 'mono' },
      { op: 'remove', path: '/theme/accent' },
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.doc.theme).toEqual({ id: 'mono' })
  })
})

describe('v1 迁移与主题注册表', () => {
  it('任意合法 v1 ScreenSpec 可迁移为 v2 ScreenDoc', () => {
    const spec = createSeedSpec()
    const doc = migrateScreenSpec(spec, { now: 1 })
    const result = validateDoc(doc, { origin: 'manual' })

    expect(result.ok, result.ok ? '' : formatIssue(result.issues[0])).toBe(true)
    expect(doc.theme.id).toBe(spec.theme.mode)
    expect(doc.blocks).toHaveLength(
      spec.slots.header.length + spec.slots.main.length + spec.slots.ticker.length + spec.slots.footer.length,
    )
    expect(doc.meta.source).toBe('migrated')
  })

  it('每个主题的文字与候选强调色都达到 4.5:1', () => {
    for (const theme of THEMES) {
      expect(contrastRatio(theme.tokens.text, theme.tokens.bg), `${theme.id} text`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(theme.tokens.muted, theme.tokens.bg), `${theme.id} muted`).toBeGreaterThanOrEqual(4.5)
      for (const accent of theme.accents) {
        expect(contrastRatio(accent, theme.tokens.bg), `${theme.id} ${accent}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})
