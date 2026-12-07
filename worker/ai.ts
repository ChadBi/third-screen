import { mockCompileRaw } from '../src/ai/mock'
import type { ChatMessage } from '../src/ai/types'
import type { Env } from './env'

/**
 * 供应商实测单次 5–30 秒；5 秒由前端进入“仍在生成”过渡态，服务端最多等 45 秒。
 * 见 docs/DECISIONS.md D026。
 */
const TIMEOUT_MS = 45_000

export type AiCallResult =
  | { ok: true; raw: string }
  | { ok: false; error: 'timeout' | 'not_configured' | 'upstream' }

export function isMockEnabled(env: Env): boolean {
  return env.AI_MOCK === '1' && env.ENVIRONMENT !== 'production'
}

/**
 * 只负责一次模型调用：超时 5 秒，错误映射成有限枚举。
 * 上游响应正文不回传给客户端，避免泄露服务端信息与密钥。
 */
export async function requestCompletion(
  env: Env,
  messages: ChatMessage[],
  prompt: string,
): Promise<AiCallResult> {
  if (isMockEnabled(env)) {
    return { ok: true, raw: mockCompileRaw(prompt) }
  }

  const baseUrl = env.AI_BASE_URL?.trim().replace(/\/+$/, '')
  const apiKey = env.AI_API_KEY?.trim()
  const model = env.AI_MODEL?.trim()

  if (!baseUrl || !apiKey || !model) {
    return { ok: false, error: 'not_configured' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: 1000,
        // 供应商是推理模型；显式关闭思考，避免 20 秒级等待。
        reasoning_effort: 'none',
        enable_thinking: false,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      return { ok: false, error: 'upstream' }
    }

    const payload: unknown = await response.json()
    const content = readContent(payload)
    if (!content) return { ok: false, error: 'upstream' }

    return { ok: true, raw: content }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, error: 'timeout' }
    }
    return { ok: false, error: 'upstream' }
  } finally {
    clearTimeout(timer)
  }
}

function readContent(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null

  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return null

  const message = (choices[0] as { message?: unknown }).message
  if (typeof message !== 'object' || message === null) return null

  const content = (message as { content?: unknown }).content
  return typeof content === 'string' && content.trim() ? content : null
}
