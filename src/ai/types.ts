import { WIDGET_TYPES } from '../core/model'
import type { Slot, ThemeTokens, Visibility, WidgetPropValue, WidgetType } from '../core/model'

/** v0.5 起 8 个组件全部落地，AI 白名单与手动 Schema 保持一致。 */
export const AI_WIDGET_TYPES = WIDGET_TYPES
export type AiWidgetType = WidgetType

/** 白名单变更时必须递增，缓存键会带上这个版本。 */
export const AI_WHITELIST_VERSION = 'ai-v2'

export type Intent = 'build' | 'action' | 'modify'

export interface AiWidgetDraft {
  type: AiWidgetType
  props: Record<string, WidgetPropValue>
  visibility: Visibility
}

export interface AiSpecDraft {
  title: string
  theme: ThemeTokens
  slots: Record<Slot, AiWidgetDraft[]>
}

/** OpenAI 兼容接口的消息结构，客户端与 Worker 共用。 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AiCompileResult {
  intent: Intent
  spec: import('../core/model').ScreenSpec | null
  title?: string
  message?: string
  cached: boolean
  remaining?: number
}
