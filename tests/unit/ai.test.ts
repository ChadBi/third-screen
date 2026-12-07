import { describe, expect, it } from 'vitest'
import { classifyIntent } from '../../src/ai/intent'
import { checkQuota, DEFAULT_AI_LIMITS } from '../../src/ai/limits'
import { extractJsonText, parseCompiledSpec } from '../../src/ai/parse'
import { safeParseAiSpec } from '../../src/ai/validate'
import { createSeedSpec } from '../../src/data/seed'
import type { ScreenSpec, WidgetType } from '../../src/core/model'

function validDraft() {
  return {
    title: '深夜宿舍',
    theme: {
      mode: 'dorm-night' as const,
      accent: '#7DD3FC',
      fontScale: 1,
      density: 'normal' as const,
    },
    slots: {
      header: [{ type: 'clock' as const, props: { format: 'HH:mm' }, visibility: 'space' as const }],
      main: [
        { type: 'note' as const, props: { text: '今晚早点睡' }, visibility: 'space' as const },
      ],
      ticker: [],
      footer: [],
    },
  }
}

describe('意图分流', () => {
  it('动作类输入不进入造屏', () => {
    expect(classifyIntent('我回来了')).toBe('action')
    expect(classifyIntent('晚安')).toBe('action')
    expect(classifyIntent('我出门了')).toBe('action')
  })

  it('修改类输入只调整现有屏', () => {
    expect(classifyIntent('把留言放大一点')).toBe('modify')
    expect(classifyIntent('换个配色，暖一点')).toBe('modify')
    expect(classifyIntent('考试周模式，东西少一点')).toBe('modify')
  })

  it('其余输入进入造屏', () => {
    expect(classifyIntent('把屏做成深夜模式，只留时间和一句晚安')).toBe('build')
    expect(classifyIntent('今天谁在宿舍？')).toBe('build')
  })
})

describe('模型输出解析', () => {
  it('剥离代码围栏', () => {
    expect(extractJsonText('```json\n{"a":1}\n```')).toBe('{"a":1}')
  })

  it('容忍 JSON 前后的解释文字', () => {
    const raw = '好的，这是结果：{"title":"x"} 希望你喜欢。'
    expect(parseCompiledSpec(raw)).toEqual({ ok: true, value: { title: 'x' } })
  })

  it('无 JSON 时返回结构化错误', () => {
    const result = parseCompiledSpec('这不是 JSON')
    expect(result.ok).toBe(false)
  })
})

describe('AI 专用校验', () => {
  it('接受合法草稿并补齐 id、槽位与 meta', () => {
    const result = safeParseAiSpec(validDraft())
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.spec.meta.title).toBe('深夜宿舍')
    expect(result.spec.slots.header[0]?.slot).toBe('header')
    expect(result.spec.slots.header[0]?.id).toBe('w-ai-header-0')
    expect(result.spec.slots.main[0]?.type).toBe('note')
  })

  it('接受 v0.5 的五个新组件（props 合法时）', () => {
    const cases: Array<{ type: WidgetType; props: Record<string, string | number> }> = [
      { type: 'countdown', props: { label: '距离周末', target: '2026-12-31' } },
      { type: 'list', props: { title: '值日', items: '周一 我\n周二 小北' } },
      { type: 'image', props: { src: 'https://example.com/a.jpg', caption: '合照' } },
      { type: 'metric', props: { label: '专注', value: '25', unit: '分钟' } },
      { type: 'vote', props: { question: '晚饭吃什么', options: '面\n饭' } },
    ]

    for (const item of cases) {
      const draft = validDraft()
      draft.slots.main = [
        { type: item.type as never, props: item.props as never, visibility: 'space' },
      ]
      expect(safeParseAiSpec(draft).ok, item.type).toBe(true)
    }
  })

  it('拒绝新组件的非法 props', () => {
    const invalid: Array<{ type: WidgetType; props: Record<string, string> }> = [
      { type: 'countdown', props: { label: '倒计时', target: '明天' } },
      { type: 'list', props: { items: '' } },
      { type: 'image', props: { src: 'http://example.com/a.jpg' } },
      { type: 'metric', props: { label: '', value: '1' } },
      { type: 'vote', props: { question: '单选', options: '只有一个' } },
    ]

    for (const item of invalid) {
      const draft = validDraft()
      draft.slots.main = [
        { type: item.type as never, props: item.props as never, visibility: 'space' },
      ]
      expect(safeParseAiSpec(draft).ok, item.type).toBe(false)
    }
  })

  it('拒绝 private 与 present 可见性', () => {
    const draft = validDraft()
    draft.slots.main[0] = {
      ...draft.slots.main[0],
      visibility: 'private' as never,
    }
    expect(safeParseAiSpec(draft).ok).toBe(false)

    const full = createSeedSpec()
    full.slots.main[0].visibility = 'private'
    expect(safeParseAiSpec(full).ok).toBe(false)
  })

  it('拒绝对比度低于 4.5:1 的强调色', () => {
    const draft = validDraft()
    draft.theme.accent = '#737373'
    expect(safeParseAiSpec(draft).ok).toBe(false)
  })

  it('拒绝非法的 clock 与 presence props', () => {
    const clock = validDraft()
    clock.slots.header[0].props = { format: 'MM:ss' }
    expect(safeParseAiSpec(clock).ok).toBe(false)

    const presence = validDraft()
    presence.slots.main = [
      {
        type: 'presence' as never,
        props: { show: 'grid' } as never,
        visibility: 'space' as never,
      },
    ]
    expect(safeParseAiSpec(presence).ok).toBe(false)
  })

  it('拒绝超长 note 文案', () => {
    const draft = validDraft()
    draft.slots.main[0].props = { text: '很长'.repeat(40) }
    expect(safeParseAiSpec(draft).ok).toBe(false)
  })

  it('拒绝空 main 槽', () => {
    const draft = validDraft()
    draft.slots.main = []
    expect(safeParseAiSpec(draft).ok).toBe(false)
  })
})

describe('AI 配额纯函数', () => {
  it('未超限时返回剩余次数', () => {
    expect(checkQuota(0, 0, DEFAULT_AI_LIMITS)).toEqual({
      ok: true,
      remainingMinute: 19,
      remainingDay: 499,
    })
  })

  it('每分钟超限与每日超限分别返回原因', () => {
    expect(checkQuota(20, 1, DEFAULT_AI_LIMITS)).toEqual({ ok: false, reason: 'minute' })
    expect(checkQuota(1, 500, DEFAULT_AI_LIMITS)).toEqual({ ok: false, reason: 'day' })
  })
})

describe('AI 生成结果与通用 Schema 对齐', () => {
  it('生成结果可以再次通过通用校验', () => {
    const result = safeParseAiSpec(validDraft())
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const reparsed = safeParseAiSpec(result.spec as unknown)
    expect(reparsed.ok).toBe(true)

    const spec: ScreenSpec = result.spec
    expect(spec.version).toBe('1.0')
  })
})
