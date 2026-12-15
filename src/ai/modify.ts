import type { ValidationIssue } from '../core/spec/validate'
import { formatIssues } from '../core/spec/validate'
import type { ScreenDoc } from '../core/spec/types'
import { patchDslText } from './compiler'
import { buildPatchMessages, buildPatchRepairMessages } from './prompt'
import type { ChatMessage, AiCallError } from './types'

/**
 * 修改类请求必须让目标字段真的变化。
 * 只靠「patch 通过校验」会把同值替换、改错字段当成成功，真实模型已经踩过（#33/#37/#39）。
 */
export type ModifyTarget = 'title' | 'theme' | 'accent' | 'density' | 'fontScale' | 'clock.hour12'

const TARGET_LABEL: Record<ModifyTarget, string> = {
  title: '标题',
  theme: '主题',
  accent: '强调色',
  density: '密度',
  fontScale: '字号',
  'clock.hour12': '12 小时制',
}

const THEME_WORDS = /主题|配色|夜间|深夜|暗|暖|冷|护眼|高对比/
const ACCENT_WORDS = /强调色|主色|accent|蓝色|绿色|黄色|白色|粉色|紫色|橙色|红色|青色|金色|颜色/i

/** 从用户原话推断本次必须变化的字段；推断不出时退化为「任意可观察字段变化」。 */
export function inferModifyTargets(prompt: string): ModifyTarget[] {
  const text = prompt.trim()
  const targets = new Set<ModifyTarget>()

  if (/标题|屏名/.test(text)) targets.add('title')
  if (/强调色|主色|accent/i.test(text) || (!THEME_WORDS.test(text) && ACCENT_WORDS.test(text))) {
    targets.add('accent')
  }
  if (THEME_WORDS.test(text)) targets.add('theme')
  if (/12\s*小时|十二小时|hour12/i.test(text)) targets.add('clock.hour12')
  if (/字号|字体|放大|缩小|大一点|小一点/.test(text)) targets.add('fontScale')
  if (/密度|间距|紧凑|宽松|东西少|东西多|精简|丰富/.test(text)) targets.add('density')

  return [...targets]
}

function tracked(doc: ScreenDoc): string {
  return JSON.stringify({
    title: doc.title,
    theme: doc.theme,
    density: doc.density,
    fontScale: doc.fontScale,
    layout: doc.layout,
    blocks: doc.blocks,
  })
}

function clockHour12Changed(before: ScreenDoc, after: ScreenDoc): boolean {
  const afterClocks = after.blocks.filter((block) => block.widget === 'clock')
  return before.blocks
    .filter((block) => block.widget === 'clock')
    .some((block) => {
      const next = afterClocks.find((candidate) => candidate.id === block.id)
      return next ? Boolean(next.props.hour12) !== Boolean(block.props.hour12) : false
    })
}

function targetChanged(before: ScreenDoc, after: ScreenDoc, target: ModifyTarget): boolean {
  switch (target) {
    case 'title':
      return before.title !== after.title
    case 'theme':
      return before.theme.id !== after.theme.id
    case 'accent':
      return (before.theme.accent ?? '') !== (after.theme.accent ?? '')
    case 'density':
      return before.density !== after.density
    case 'fontScale':
      return before.fontScale !== after.fontScale
    case 'clock.hour12':
      return clockHour12Changed(before, after)
  }
}

function noClockIssue(): ValidationIssue {
  return {
    layer: 'policy',
    path: ['blocks'],
    message: '修改未生效：当前屏没有时钟组件，无法改成 12 小时制',
  }
}

/** patch 通过校验还不够：目标字段没变就返回 issue，交给修复轮。 */
export function checkModifyProgress(
  before: ScreenDoc,
  after: ScreenDoc,
  prompt: string,
): ValidationIssue[] {
  const targets = inferModifyTargets(prompt)

  if (targets.length === 0) {
    return tracked(before) === tracked(after)
      ? [{ layer: 'policy', path: ['patch'], message: '修改未生效：这次 patch 没有改变屏幕内容' }]
      : []
  }

  return targets.flatMap((target) => {
    if (target === 'clock.hour12' && !before.blocks.some((block) => block.widget === 'clock')) {
      return [noClockIssue()]
    }
    return targetChanged(before, after, target)
      ? []
      : [
          {
            layer: 'policy' as const,
            path: target === 'clock.hour12' ? ['blocks'] : target.split('.'),
            message: `修改未生效：${TARGET_LABEL[target]}没有变化`,
          },
        ]
  })
}

/** 单次 patch 的判定：先应用与六层校验，再对比目标字段。 */
export function evaluateModify(
  before: ScreenDoc,
  raw: string,
  prompt: string,
): { ok: true; doc: ScreenDoc } | { ok: false; issues: ValidationIssue[] } {
  const patched = patchDslText(before, raw)
  if (!patched.ok) return patched

  const issues = checkModifyProgress(before, patched.doc, prompt)
  return issues.length > 0 ? { ok: false, issues } : patched
}

export type ModifyCall =
  | { ok: true; raw: string }
  | { ok: false; error: AiCallError }

export type ModifyResult =
  | { ok: true; doc: ScreenDoc; repaired: boolean }
  | { ok: false; kind: 'call'; error: AiCallError }
  | { ok: false; kind: 'invalid'; issues: ValidationIssue[] }

/**
 * 第一次 patch 失败或目标字段没变时，带着具体原因与候选值再修复一次。
 * 修复后仍不达标就返回可读 issue，调用方保留上一版。
 */
export async function runModify(
  prompt: string,
  before: ScreenDoc,
  call: (messages: ChatMessage[]) => Promise<ModifyCall>,
): Promise<ModifyResult> {
  const first = await call(buildPatchMessages(prompt, before))
  if (!first.ok) return { ok: false, kind: 'call', error: first.error }

  const firstCheck = evaluateModify(before, first.raw, prompt)
  if (firstCheck.ok) return { ok: true, doc: firstCheck.doc, repaired: false }

  const repair = await call(
    buildPatchRepairMessages(prompt, before, first.raw, formatIssues(firstCheck.issues)),
  )
  if (!repair.ok) return { ok: false, kind: 'call', error: repair.error }

  const secondCheck = evaluateModify(before, repair.raw, prompt)
  if (!secondCheck.ok) return { ok: false, kind: 'invalid', issues: secondCheck.issues }

  return { ok: true, doc: secondCheck.doc, repaired: true }
}
