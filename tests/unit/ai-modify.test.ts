import { describe, expect, it } from 'vitest'
import {
  checkModifyProgress,
  evaluateModify,
  inferModifyTargets,
  runModify,
} from '../../src/ai/modify'
import { buildPatchMessages, buildPatchRepairMessages } from '../../src/ai/prompt'
import type { ModifyCall } from '../../src/ai/modify'
import { buildPresetDoc } from '../../src/core/layout/presets'
import { themeById } from '../../src/core/theme/themes'

function baseDoc() {
  return buildPresetDoc('classic', { now: 1 })
}

function patch(path: string, value: unknown): string {
  return JSON.stringify([{ op: 'replace', path, value }])
}

function calls(...responses: ModifyCall[]) {
  let index = 0
  return async (): Promise<ModifyCall> => responses[Math.min(index++, responses.length - 1)]
}

describe('modify 目标字段推断', () => {
  it('真实模型暴露的四类 prompt 都能推断出目标字段', () => {
    expect(inferModifyTargets('把留言放大一点')).toEqual(['fontScale'])
    expect(inferModifyTargets('换成夜间主题')).toEqual(['theme'])
    expect(inferModifyTargets('时钟改成 12 小时制')).toEqual(['clock.hour12'])
    expect(inferModifyTargets('强调色换成蓝色')).toEqual(['accent'])
    expect(inferModifyTargets('考试周模式，东西少一点')).toEqual(['density'])
    expect(inferModifyTargets('把标题改成「欢迎回家」')).toEqual(['title'])
  })

  it('多目标 prompt 要求每个目标都变化', () => {
    expect(inferModifyTargets('换成夜间主题，字号大一点')).toEqual(['theme', 'fontScale'])
  })
})

describe('修改必须真的生效', () => {
  it('同值 replace 不算成功', () => {
    const before = baseDoc()
    const result = evaluateModify(
      before,
      patch('/fontScale', before.fontScale),
      '把留言放大一点',
    )

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0]?.message).toContain('字号没有变化')
  })

  it('改对字段但值域非法仍失败', () => {
    const result = evaluateModify(baseDoc(), patch('/fontScale', 2), '把留言放大一点')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0]?.layer).toBe('policy')
  })

  it('目标字段变化后通过', () => {
    const before = baseDoc()
    const result = evaluateModify(before, patch('/fontScale', 1.2), '把留言放大一点')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.doc.fontScale).toBe(1.2)
  })

  it('主题同值修改会失败，夜间主题真正切换后通过', () => {
    const before = baseDoc()
    const same = evaluateModify(before, patch('/theme/id', before.theme.id), '换成夜间主题')
    expect(same.ok).toBe(false)

    const changed = evaluateModify(before, patch('/theme/id', 'midnight'), '换成夜间主题')
    expect(changed.ok).toBe(true)
  })

  it('没有时钟组件时不能假装改成 12 小时制', () => {
    const before = baseDoc()
    const noClock = {
      ...before,
      blocks: before.blocks.filter((block) => block.widget !== 'clock'),
      layout: {
        type: 'region' as const,
        role: 'main' as const,
        children: before.layout.type === 'region' ? before.layout.children : [],
      },
    }
    const issues = checkModifyProgress(noClock, noClock, '时钟改成 12 小时制')
    expect(issues[0]?.message).toContain('没有时钟组件')
  })
})

describe('patch 修复轮', () => {
  it('目标字段没变会触发一次修复，修复后成功', async () => {
    const before = baseDoc()
    let count = 0
    const result = await runModify('把留言放大一点', before, async () => {
      count += 1
      return count === 1
        ? { ok: true, raw: patch('/fontScale', before.fontScale) }
        : { ok: true, raw: patch('/fontScale', 1.2) }
    })

    expect(count).toBe(2)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.repaired).toBe(true)
    expect(result.doc.fontScale).toBe(1.2)
  })

  it('修复后仍无变化返回可读失败，不落文档', async () => {
    const before = baseDoc()
    const raw = patch('/fontScale', before.fontScale)
    const result = await runModify(
      '把留言放大一点',
      before,
      calls({ ok: true, raw }, { ok: true, raw }),
    )

    expect(result.ok).toBe(false)
    if (result.ok || result.kind !== 'invalid') return
    expect(result.issues[0]?.message).toContain('字号没有变化')
    expect(result.issues[0]?.layer).toBe('policy')
  })

  it('强调色被校验拦下后，修复提示会给出当前主题候选色', () => {
    const before = baseDoc()
    const accents = themeById(before.theme.id)?.accents ?? []
    const messages = buildPatchRepairMessages(
      '强调色换成蓝色',
      before,
      patch('/theme/accent', '#123456'),
      'AI 策略 · theme.accent: AI 的强调色必须来自主题候选色',
    )
    const content = messages[messages.length - 1]?.content ?? ''

    expect(content).toContain('候选值提示')
    expect(content).toContain(accents[0] ?? '')
  })

  it('候选色提示后修复成功', async () => {
    const before = baseDoc()
    const accents = themeById(before.theme.id)?.accents ?? []
    const result = await runModify(
      '强调色换成蓝色',
      before,
      calls(
        { ok: true, raw: patch('/theme/accent', '#123456') },
        { ok: true, raw: patch('/theme/accent', accents[0]) },
      ),
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.repaired).toBe(true)
    expect(result.doc.theme.accent).toBe(accents[0])
  })

  it('模型调用失败直接返回调用错误', async () => {
    const result = await runModify('把留言放大一点', baseDoc(), async () => ({
      ok: false,
      error: 'timeout',
    }))
    expect(result).toEqual({ ok: false, kind: 'call', error: 'timeout' })
  })
})

describe('patch prompt 候选值', () => {
  it('system prompt 列出主题与强调色候选', () => {
    const before = baseDoc()
    const system = buildPatchMessages('强调色换成蓝色', before)[0]?.content ?? ''
    const accents = themeById(before.theme.id)?.accents ?? []

    expect(system).toContain('theme.id 只能取')
    expect(system).toContain('paper')
    expect(system).toContain(accents[0] ?? '')
    expect(system).toContain('fontScale：0.85–1.5')
  })
})
