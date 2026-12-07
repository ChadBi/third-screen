import type { Slot, ThemeTokens, Visibility, WidgetPropValue } from '../core/model'

/** AI 只能生成已落地的三个组件，其余组件在 v0.5 前只渲染占位。 */
export const AI_WIDGET_TYPES = ['clock', 'note', 'presence'] as const
export type AiWidgetType = (typeof AI_WIDGET_TYPES)[number]

/** 白名单变更时必须递增，缓存键会带上这个版本。 */
export const AI_WHITELIST_VERSION = 'ai-v1'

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
