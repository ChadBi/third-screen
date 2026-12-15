import type { ScreenDoc } from '../core/spec/types'
import { THEMES, THEME_IDS, themeById } from '../core/theme/themes'
import {
  buildCatalog,
  catalogHash,
  renderCatalog,
  selectCatalog,
} from './catalog'
import type { ChatMessage } from './types'

/**
 * 组件说明由 manifest 注册表生成：新增组件不需要改 prompt。
 * 输出固定为 DSL v2（ScreenDoc 草稿），不再输出 v1 slots。
 */
const FULL_CATALOG = buildCatalog()

/** 缓存键的一部分：manifest 变更后 prompt 缓存自动失效。 */
export const AI_CATALOG_HASH = catalogHash(FULL_CATALOG)

const THEME_ACCENT_GUIDE = THEMES.map(
  (theme) => `  - ${theme.id}：${theme.accents.join(' / ')}`,
).join('\n')

/**
 * 候选值必须直接写进 prompt：模型看不到斜杠后的校验器，
 * 只写「必须是候选色」会让它给出 #38 那种自定义蓝。
 */
const FIELD_GUIDE = `字段候选与取值范围：
- theme.id 只能取：${THEME_IDS.join(' | ')}
- theme.accent 只能取当前主题的候选色；各主题候选如下：
${THEME_ACCENT_GUIDE}
- density：compact | comfortable | spacious
- fontScale：0.85–1.5（步进 0.05）
- title：1–24 字
- size：sm | md | lg | hero
- clock.hour12：true | false
- clock.format：auto | HH:mm | HH:mm:ss`

const BASE_PROMPT = `你是“第三块屏”的造屏编译器。把用户的一句话翻译成一块可在旧手机竖屏上显示的屏。

只输出一个 JSON 对象，不要解释、不要 Markdown、不要代码围栏。JSON 必须是 DSL v2 草稿：
{
  "title": "不超过 16 个字的屏标题",
  "theme": { "id": "${THEME_IDS.join(' | ')}", "accent": "#RRGGBB（可选）" },
  "density": "compact | comfortable | spacious",
  "fontScale": 0.9 到 1.25 之间的数字,
  "blocks": [
    {
      "key": "b1",
      "widget": "组件 id",
      "role": "header | main | aside | ticker | footer",
      "size": "sm | md | lg | hero",
      "props": { "字段": "值" },
      "visibility": "space"
    }
  ]
}

组件只能从下面的目录里选，props 不允许出现目录之外的字段：
{CATALOG}

硬性约束：
1. 只允许目录中的组件，禁止自定义组件、外部脚本、HTML、class/style 字段。
2. 每块屏 1–24 个组件；必须至少有一个组件落在 main（布局由编译器按 role 合成，不必手写 layout）。
3. 只允许 visibility "space"；不要生成 private 或 present。
4. 主题 id 必须来自主题注册表；accent 可选，且必须是该主题候选色之一。
5. 不要编造事实：待办、日历、记事本只能创建空内容；相册不能生成照片或外链；天气、快递、物流没有数据源时用一句话说明，不要假装能显示。
6. clock 由设备实时渲染，不要写死时间；presence 只描述“谁在”，不要编造姓名。
7. 投票、列表、指标只放用户明确提到的内容，不要编造具体人名或数据。
8. 用户要求调整现有屏时，如果意图是修改，只输出 patch，不重发整份文档；patch 后仍会走完整校验。
9. 屏幕是慢层：不要生成会实时变化的数字、排名或实时消息内容。

${FIELD_GUIDE}`

export interface CompileContext {
  currentDoc?: ScreenDoc
}

function systemPrompt(prompt: string): string {
  const selected = selectCatalog(FULL_CATALOG, prompt, 12)
  return BASE_PROMPT.replace('{CATALOG}', renderCatalog(selected))
}

export function buildCompileMessages(prompt: string, context?: CompileContext): ChatMessage[] {
  return [
    { role: 'system', content: systemPrompt(prompt) },
    {
      role: 'user',
      content: JSON.stringify({
        instruction: prompt,
        currentDoc: context?.currentDoc ?? null,
      }),
    },
  ]
}

/** 修复轮：把上一次失败原因交回模型，只允许重写 JSON。 */
export function buildRepairMessages(
  prompt: string,
  previous: string,
  error: string,
  context?: CompileContext,
): ChatMessage[] {
  return [
    ...buildCompileMessages(prompt, context),
    { role: 'assistant', content: previous.slice(0, 4000) },
    {
      role: 'user',
      content: `上面的输出未通过校验：${error}。请只输出修正后的 DSL JSON 对象，不要解释。`,
    },
  ]
}

const PATCH_PROMPT = `你是“第三块屏”的屏幕修改器。只输出一个 JSON patch 数组，不要输出整份文档，不要解释、不要 Markdown、不要代码围栏。

patch 元素格式：
{ "op": "replace | add | remove", "path": "/允许的路径", "value": 新值 }

允许的路径只有：
- /title
- /theme/id
- /theme/accent
- /density
- /fontScale
- /layout
- /blocks/{块 id}/size
- /blocks/{块 id}/visibility
- /blocks/{块 id}/props/{字段名}

硬性约束：
1. 只改用户明确要求的部分，其他块与字段必须保持原样。
2. 不能改块 id、widget、widgetVersion，也不能新增/删除块。
3. 目标字段必须真的变化：同值 replace、改错路径或只动别的字段都会判定失败并进入修复轮。
4. 主题 id 与 accent 只能取下面列出的候选值，不要自造颜色。
5. 修改后仍会走六层校验；任何字段越界都会被拒绝并回退上一版。
6. 不要输出解释文字，只输出 JSON 数组。

${FIELD_GUIDE}`

export function buildPatchMessages(prompt: string, currentDoc: ScreenDoc): ChatMessage[] {
  return [
    { role: 'system', content: PATCH_PROMPT },
    {
      role: 'user',
      content: JSON.stringify({
        instruction: prompt,
        currentDoc,
        currentThemeAccents: themeById(currentDoc.theme.id)?.accents ?? [],
      }),
    },
  ]
}

function repairHint(doc: ScreenDoc, error: string): string {
  const accents = themeById(doc.theme.id)?.accents ?? []
  const parts: string[] = []

  if (/accent|强调色/i.test(error)) {
    parts.push(
      `当前主题 ${doc.theme.id} 的 accent 候选只有：${accents.join(' / ') || '(无)'}，必须原样使用其中一个。`,
    )
  }
  if (/theme|主题/i.test(error)) {
    parts.push(`theme.id 只能取：${THEME_IDS.join(' | ')}。`)
  }
  if (/fontScale|字号/i.test(error)) {
    parts.push('fontScale 必须在 0.85–1.5 之间，并且不能与当前值相同。')
  }
  if (/density|密度/i.test(error)) {
    parts.push('density 只能取 compact、comfortable 或 spacious，并且不能与当前值相同。')
  }
  if (/hour12|12 小时/i.test(error)) {
    parts.push('clock.hour12 只能取 true 或 false，并且不能与当前值相同。')
  }

  return parts.length > 0 ? `候选值提示：${parts.join(' ')} ` : ''
}

/** patch 修复轮：把具体字段错误与候选值交回模型。 */
export function buildPatchRepairMessages(
  prompt: string,
  currentDoc: ScreenDoc,
  previous: string,
  error: string,
): ChatMessage[] {
  return [
    ...buildPatchMessages(prompt, currentDoc),
    { role: 'assistant', content: previous.slice(0, 4000) },
    {
      role: 'user',
      content: `上面的 patch 未通过校验：${error}。${repairHint(
        currentDoc,
        error,
      )}请只输出修正后的 JSON patch 数组，不要解释。`,
    },
  ]
}
