import type { ScreenSpec } from '../core/model'
import { THEME_IDS } from '../core/theme/themes'
import { buildCatalog, renderCatalog } from './catalog'
import type { ChatMessage } from './types'

/**
 * 组件说明由 manifest 注册表生成：新增组件不需要改 prompt。
 * 这里仍然是 v1 的 slots 输出格式，Worker 与旧客户端无需同步升级；
 * 新 DSL（layout + blocks）走 `core/dsl`，由 Phase 5 接入在线链路。
 */
const CATALOG = buildCatalog()
const CATALOG_TEXT = renderCatalog(CATALOG)

const SYSTEM_PROMPT = `你是“第三块屏”的造屏编译器。把用户的一句话翻译成一块可在旧手机竖屏上显示的屏。

只输出一个 JSON 对象，不要解释、不要 Markdown、不要代码围栏。JSON 结构必须是：
{
  "title": "不超过 16 个字的屏标题",
  "theme": {
    "mode": "${THEME_IDS.join(' | ')}",
    "accent": "#RRGGBB",
    "fontScale": 0.9 到 1.3 之间的数字,
    "density": "low | normal"
  },
  "slots": {
    "header": [组件],
    "main": [组件],
    "ticker": [组件],
    "footer": [组件]
  }
}

组件只能是以下 ${CATALOG.length} 种，props 不允许出现其他字段：
${CATALOG_TEXT}

硬性约束：
1. 只允许上述组件，禁止自定义组件、外部脚本与任何 HTML。
2. 槽位数量：header 最多 2 个，main 最多 2 个，ticker 最多 5 个，footer 最多 3 个；main 至少 1 个。
3. visibility 只能是 "space"；不要生成 private 或 present。
4. 主题必须保证强调色与背景对比度至少 4.5:1；优先使用主题候选色。
5. presence 只描述“谁在”的状态，不要编造成员姓名；clock 由设备实时渲染，不要写死时间。
6. 无数据源的内容（天气、快递、实时物流、真实照片）不要假装能显示，改用一句说明性 note。
7. 用户要求调整现有屏时，只改主题与槽位排布，不要丢掉现有仍可用的内容。
8. 投票、列表、指标只放用户明确提到的内容，不要编造具体人名或数据。`

export interface CompileContext {
  currentSpec?: ScreenSpec
}

export function buildCompileMessages(prompt: string, context?: CompileContext): ChatMessage[] {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: JSON.stringify({
        instruction: prompt,
        currentSpec: context?.currentSpec ?? null,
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
      content: `上面的输出未通过校验：${error}。请只输出修正后的 JSON 对象，不要解释。`,
    },
  ]
}
