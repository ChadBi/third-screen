import type { ScreenDoc } from '../core/spec/types'

/** 白名单/catalog 版本；catalog 变化时缓存键自动失效。 */
export const AI_WHITELIST_VERSION = 'ai-v4'

export type Intent = 'build' | 'action' | 'modify'

/** OpenAI 兼容接口的消息结构，客户端与 Worker 共用。 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** 控制端可读的校验错误；字段路径与层级都保留。 */
export interface AiIssue {
  layer: string
  path: Array<string | number>
  message: string
}

export interface AiCompileResult {
  intent: Intent
  /** DSL v2 文档；action 类为 null。 */
  doc: ScreenDoc | null
  title?: string
  message?: string
  issues?: AiIssue[]
  cached: boolean
  remaining?: number
}
