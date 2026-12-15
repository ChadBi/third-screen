import { describe, expect, it } from 'vitest'
import { compileDslText, patchDslText } from '../../src/ai/compiler'
import { mockCompileRaw, mockPatchRaw } from '../../src/ai/mock'
import { buildPresetDoc } from '../../src/core/layout/presets'
import { SCENE_TEMPLATES, SCENE_TEMPLATE_GROUPS, buildSceneDoc } from '../../src/core/dsl/scenes'
import { formatIssue, validateDoc } from '../../src/core/spec/validate'
import type { ScreenDoc } from '../../src/core/spec/types'
import { PROMPTS } from '../prompts/cases.mjs'

/** modify 用例必须让目标字段真的发生变化。 */
function changed(base: ScreenDoc, next: ScreenDoc, field: string | undefined): boolean {
  switch (field) {
    case 'title':
      return next.title !== base.title
    case 'theme':
      return next.theme.id !== base.theme.id
    case 'accent':
      return next.theme.accent !== base.theme.accent
    case 'density':
      return next.density !== base.density
    case 'fontScale':
      return next.fontScale !== base.fontScale
    case 'clock.hour12': {
      const hour12 = (doc: ScreenDoc) =>
        doc.blocks.find((block) => block.widget === 'clock')?.props.hour12 ?? false
      return hour12(next) !== hour12(base)
    }
    default:
      return false
  }
}

const BUILDS = PROMPTS.filter((item) => item.intent === 'build')
const MODIFIES = PROMPTS.filter((item) => item.intent === 'modify')
/** 场景模板必须覆盖的六类基础组件。 */
const TEMPLATE_WIDGETS = ['clock', 'album', 'board', 'todo', 'calendar', 'notebook']
const MAIN_WIDGETS = [
  'clock',
  'album',
  'board',
  'todo',
  'calendar',
  'notebook',
  'agenda',
  'weather',
  'timer',
  'daily-quote',
  'chat-wall',
  'drawing',
  'voice-note',
  'photo-wall',
]

describe('AI mock prompt 回归（DSL v2）', () => {
  it('40 条中文一句话，覆盖 14 个组件与 modify', () => {
    expect(PROMPTS).toHaveLength(40)
    expect(new Set(PROMPTS.map((item) => item.id)).size).toBe(40)
    expect(BUILDS).toHaveLength(32)
    expect(MODIFIES).toHaveLength(8)
  })

  it('每条 build prompt 都能编译成合法 ScreenDoc', () => {
    for (const item of BUILDS) {
      const result = compileDslText(mockCompileRaw(item.prompt), { origin: 'ai', now: 1 })
      expect(result.ok, `${item.prompt} -> ${result.ok ? '' : formatIssue(result.issues[0])}`).toBe(
        true,
      )
      if (!result.ok) continue

      expect(result.doc.version).toBe('2.0')
      const required = item.widgets ?? (item.widget ? [item.widget] : [])
      const seen = new Set(result.doc.blocks.map((block) => block.widget))
      for (const widget of required) {
        expect(seen.has(widget), `${item.prompt} 缺少 ${widget}`).toBe(true)
      }
      if (item.anyOf) {
        expect(
          item.anyOf.some((widget) => seen.has(widget)),
          `${item.prompt} 需要命中 ${item.anyOf.join(' 或 ')}`,
        ).toBe(true)
      }
    }
  })

  it('覆盖 14 个主力组件', () => {
    const seen = new Set<string>()
    for (const item of BUILDS) {
      const result = compileDslText(mockCompileRaw(item.prompt), { origin: 'ai', now: 1 })
      if (result.ok) result.doc.blocks.forEach((block) => seen.add(block.widget))
    }

    for (const widget of MAIN_WIDGETS) {
      expect(seen.has(widget), `缺少 ${widget}`).toBe(true)
    }
  })

  it('组合指令同时带出第二个组件', () => {
    for (const item of BUILDS) {
      if (!item.widgets) continue
      const result = compileDslText(mockCompileRaw(item.prompt), { origin: 'ai', now: 1 })
      expect(result.ok).toBe(true)
      if (!result.ok) continue

      const seen = new Set(result.doc.blocks.map((block) => block.widget))
      for (const widget of item.widgets) {
        expect(seen.has(widget), `${item.prompt} 缺少 ${widget}`).toBe(true)
      }
    }
  })

  it('modify prompt 只发 patch，应用后不丢其它内容', () => {
    const base = buildPresetDoc('classic', { now: 1 })
    const originalNote = base.blocks.find((block) => block.id === 'b-note')?.props.text
    const originalCount = base.blocks.length

    for (const item of MODIFIES) {
      const result = patchDslText(base, mockPatchRaw(item.prompt, base))
      expect(result.ok, `${item.prompt} -> ${result.ok ? '' : formatIssue(result.issues[0])}`).toBe(
        true,
      )
      if (!result.ok) continue

      expect(result.doc.blocks).toHaveLength(originalCount)
      expect(result.doc.blocks.find((block) => block.id === 'b-note')?.props.text).toBe(
        originalNote,
      )
      expect(result.doc.meta.updatedAt).toBeGreaterThan(base.meta.updatedAt)
      expect(changed(base, result.doc, item.field), `${item.prompt} 未改动 ${item.field}`).toBe(true)
    }
  })

  it('非法 mock 输出被拒绝，不产生文档', () => {
    const result = compileDslText(mockCompileRaw('INVALID'), { origin: 'ai', now: 1 })
    expect(result.ok).toBe(false)
  })
})

describe('10 个场景模板', () => {
  it('数量为 10，且每个模板都落在用途分组内', () => {
    expect(SCENE_TEMPLATES).toHaveLength(10)

    for (const group of SCENE_TEMPLATE_GROUPS) {
      expect(SCENE_TEMPLATES.some((template) => template.group === group.id)).toBe(true)
    }
    for (const template of SCENE_TEMPLATES) {
      expect(
        SCENE_TEMPLATE_GROUPS.some((group) => group.id === template.group),
        `${template.name} 缺少用途分组`,
      ).toBe(true)
    }
  })

  it('全部走 compileDsl + validateDoc，并覆盖六类主组件', () => {
    const primary = new Set<string>()

    for (const template of SCENE_TEMPLATES) {
      const result = buildSceneDoc(template.id, { now: 1 })
      expect(
        result.ok,
        `${template.name} -> ${result.ok ? '' : formatIssue(result.issues[0])}`,
      ).toBe(true)
      if (!result.ok) continue

      const checked = validateDoc(result.doc, { origin: 'manual' })
      expect(checked.ok, template.name).toBe(true)
      expect(result.doc.meta.source).toBe('preset')
      expect(result.doc.blocks.some((block) => block.widget === template.primaryWidget)).toBe(true)
      primary.add(template.primaryWidget)
    }

    for (const widget of TEMPLATE_WIDGETS) {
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

  it('照片墙：photo-wall 主区 + 小钟页眉，空相册', () => {
    const result = buildSceneDoc('photo-wall', { now: 1 })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(validateDoc(result.doc, { origin: 'manual' }).ok).toBe(true)
    const wall = result.doc.blocks.find((block) => block.widget === 'photo-wall')
    const clock = result.doc.blocks.find((block) => block.widget === 'clock')

    expect(wall?.size).toBe('hero')
    expect(wall?.props.maxPhotos).toBe(4)
    expect(wall?.props.emptyText).toBe('还没有照片')
    expect(clock?.size).toBe('sm')
    expect(clock?.props.format).toBe('HH:mm')
  })

  it('聊天墙：chat-wall 主区 + 每日一句页脚，不预置消息', () => {
    const result = buildSceneDoc('chat-wall', { now: 1 })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(validateDoc(result.doc, { origin: 'manual' }).ok).toBe(true)
    const chat = result.doc.blocks.find((block) => block.widget === 'chat-wall')
    const quote = result.doc.blocks.find((block) => block.widget === 'daily-quote')

    expect(chat?.props.filter).toBe('today')
    expect(chat?.props.emptyText).toBe('还没有人说话')
    expect(quote?.size).toBe('sm')
    expect(quote?.props.mode).toBe('daily')
    expect(quote?.props.text).toBe('')
  })

  it('画板：drawing 整屏 + 一行提示，不预置笔迹', () => {
    const result = buildSceneDoc('drawing', { now: 1 })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(validateDoc(result.doc, { origin: 'manual' }).ok).toBe(true)
    const canvas = result.doc.blocks.find((block) => block.widget === 'drawing')
    const hint = result.doc.blocks.find((block) => block.widget === 'note')

    expect(canvas?.size).toBe('hero')
    expect(canvas?.props.emptyText).toBe('在控制端画点什么')
    expect(hint?.props.text).toBe('在控制端画，屏上同步')
  })

  it('专注计时：timer 番茄 + todo 今日，不预置任务', () => {
    const result = buildSceneDoc('focus-timer', { now: 1 })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(validateDoc(result.doc, { origin: 'manual' }).ok).toBe(true)
    const timer = result.doc.blocks.find((block) => block.widget === 'timer')
    const todo = result.doc.blocks.find((block) => block.widget === 'todo')

    expect(timer?.size).toBe('hero')
    expect(timer?.props.mode).toBe('pomodoro')
    expect(timer?.props.focusSec).toBe(1500)
    expect(todo?.size).toBe('lg')
    expect(todo?.props.view).toBe('today')
    expect(todo?.props.emptyText).toBe('今天还没有安排')
  })

  it('未知模板返回结构化错误', () => {
    const result = buildSceneDoc('ghost', { now: 1 })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0]?.layer).toBe('structure')
  })
})
