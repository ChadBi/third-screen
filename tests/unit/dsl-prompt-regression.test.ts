import { describe, expect, it } from 'vitest'
import { compileDslText, patchDslText } from '../../src/ai/compiler'
import { mockCompileRaw, mockPatchRaw } from '../../src/ai/mock'
import { buildPresetDoc } from '../../src/core/layout/presets'
import { SCENE_TEMPLATES, buildSceneDoc } from '../../src/core/dsl/scenes'
import { formatIssue, validateDoc } from '../../src/core/spec/validate'
import { PROMPTS } from '../prompts/cases.mjs'

const BUILDS = PROMPTS.filter((item) => item.intent === 'build')
const MODIFIES = PROMPTS.filter((item) => item.intent === 'modify')
const M1_WIDGETS = ['clock', 'album', 'board', 'todo', 'calendar', 'notebook']

describe('AI mock prompt 回归（DSL v2）', () => {
  it('至少 20 条中文一句话，含 modify', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(20)
    expect(BUILDS.length).toBeGreaterThanOrEqual(19)
    expect(MODIFIES.length).toBeGreaterThanOrEqual(1)
  })

  it('每条 build prompt 都能编译成合法 ScreenDoc', () => {
    for (const item of BUILDS) {
      const result = compileDslText(mockCompileRaw(item.prompt), { origin: 'ai', now: 1 })
      expect(result.ok, `${item.prompt} -> ${result.ok ? '' : formatIssue(result.issues[0])}`).toBe(true)
      if (!result.ok) continue

      expect(result.doc.version).toBe('2.0')
      expect(result.doc.blocks.some((block) => block.widget === item.widget), item.prompt).toBe(true)
    }
  })

  it('覆盖 M1 六类组件', () => {
    const seen = new Set<string>()
    for (const item of BUILDS) {
      const result = compileDslText(mockCompileRaw(item.prompt), { origin: 'ai', now: 1 })
      if (result.ok) result.doc.blocks.forEach((block) => seen.add(block.widget))
    }

    for (const widget of M1_WIDGETS) {
      expect(seen.has(widget), `缺少 ${widget}`).toBe(true)
    }
  })

  it('modify prompt 只发 patch，应用后不丢其它内容', () => {
    const base = buildPresetDoc('classic', { now: 1 })
    const originalNote = base.blocks.find((block) => block.id === 'b-note')?.props.text
    const originalCount = base.blocks.length

    for (const item of MODIFIES) {
      const result = patchDslText(base, mockPatchRaw(item.prompt, base))
      expect(result.ok, `${item.prompt} -> ${result.ok ? '' : formatIssue(result.issues[0])}`).toBe(true)
      if (!result.ok) continue

      expect(result.doc.blocks).toHaveLength(originalCount)
      expect(result.doc.blocks.find((block) => block.id === 'b-note')?.props.text).toBe(originalNote)
      expect(result.doc.meta.updatedAt).toBeGreaterThan(base.meta.updatedAt)
    }
  })

  it('非法 mock 输出被拒绝，不产生文档', () => {
    const result = compileDslText(mockCompileRaw('INVALID'), { origin: 'ai', now: 1 })
    expect(result.ok).toBe(false)
  })
})

describe('6 个 M1 场景模板', () => {
  it('全部走 compileDsl + validateDoc，并覆盖六类主组件', () => {
    const primary = new Set<string>()

    for (const template of SCENE_TEMPLATES) {
      const result = buildSceneDoc(template.id, { now: 1 })
      expect(result.ok, `${template.name} -> ${result.ok ? '' : formatIssue(result.issues[0])}`).toBe(true)
      if (!result.ok) continue

      const checked = validateDoc(result.doc, { origin: 'manual' })
      expect(checked.ok, template.name).toBe(true)
      expect(result.doc.meta.source).toBe('preset')
      expect(result.doc.blocks.some((block) => block.widget === template.primaryWidget)).toBe(true)
      primary.add(template.primaryWidget)
    }

    for (const widget of M1_WIDGETS) {
      expect(primary.has(widget), `模板缺少 ${widget}`).toBe(true)
    }
  })

  it('模板不预置照片、待办、日历事件或记事本正文', () => {
    for (const template of SCENE_TEMPLATES) {
      const result = buildSceneDoc(template.id, { now: 1 })
      expect(result.ok).toBe(true)
      if (!result.ok) continue

      for (const block of result.doc.blocks) {
        if (block.widget === 'todo' || block.widget === 'calendar' || block.widget === 'notebook') {
          expect(block.props.items ?? block.props.text ?? '').toBe('')
        }
      }
    }
  })

  it('未知模板返回结构化错误', () => {
    const result = buildSceneDoc('ghost', { now: 1 })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0]?.layer).toBe('structure')
  })
})
