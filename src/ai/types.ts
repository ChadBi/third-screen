import type { Slot, ThemeTokens, Visibility, WidgetPropValue } from '../core/model'

/** 白名单来自 manifest 注册表，不再维护第二份组件字面量。 */
export const AI_WHITELIST_VERSION = 'ai-v3'

export type Intent = 'build' | 'action' | 'modify'

export interface AiWidgetDraft {
  type: string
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
