import type { IncomingMessage, ServerResponse } from 'node:http'
import { compileDslText, patchDslText } from '../src/ai/compiler'
import { classifyIntent } from '../src/ai/intent'
import { mockCompileRaw, mockPatchRaw } from '../src/ai/mock'
import {
  AI_CATALOG_HASH,
  buildCompileMessages,
  buildPatchMessages,
  buildPatchRepairMessages,
  buildRepairMessages,
} from '../src/ai/prompt'
import type { ChatMessage } from '../src/ai/types'
import { AI_WHITELIST_VERSION } from '../src/ai/types'
import type { ScreenDoc } from '../src/core/spec/types'
import type { ValidationIssue } from '../src/core/spec/validate'
import { formatIssues, validateDoc } from '../src/core/spec/validate'
import type { ServerConfig } from './config'
import { readJson, sendJson } from './http'
import { hashToken, SPACE_ID_PATTERN } from './security'
import type { Store } from './store'

/** 供应商实测单次 5–30 秒；前端 5 秒进入过渡态，服务端最多等 45 秒。 */
const TIMEOUT_MS = 45_000

export interface AiContext {
  config: ServerConfig
  store: Store
}

type AiCallResult =
  { ok: true; raw: string } | { ok: false; error: 'timeout' | 'not_configured' | 'upstream' }

function tokenFrom(req: IncomingMessage, url: URL): string {
  const header = req.headers.authorization ?? ''
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim()
  return url.searchParams.get('token') ?? ''
}

function hashKey(input: string): string {
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

/** 只负责一次模型调用；上游正文不回传，避免泄露服务端信息与密钥。 */
export async function requestCompletion(
  config: ServerConfig,
  messages: ChatMessage[],
  mockRaw: string,
): Promise<AiCallResult> {
  if (config.ai.mock) return { ok: true, raw: mockRaw }

  const { baseUrl, apiKey, model } = config.ai
  if (!baseUrl || !apiKey || !model) return { ok: false, error: 'not_configured' }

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
        // 推理模型显式关闭思考，避免 20 秒级等待。
        reasoning_effort: 'none',
        enable_thinking: false,
      }),
      signal: controller.signal,
    })

    if (!response.ok) return { ok: false, error: 'upstream' }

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

function aiError(code: 'timeout' | 'not_configured' | 'upstream') {
  if (code === 'timeout') return { status: 504, code: 'ai_timeout' }
  if (code === 'not_configured') return { status: 503, code: 'ai_unconfigured' }
  return { status: 502, code: 'ai_upstream' }
}

function invalidDoc(res: ServerResponse, issues: ValidationIssue[]): void {
  sendJson(res, 422, {
    error: 'invalid_doc',
    message: `模型返回的屏不合法：${formatIssues(issues)}`,
    issues,
  })
}

/**
 * 与 Cloudflare 版 `/api/ai/compile` 逐字段一致：
 * 配额与缓存按空间计数，命中缓存不计配额，模型输出必须过 `validateDoc` 才能返回。
 */
export async function handleAiCompile(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: AiContext,
): Promise<void> {
  const body = await readJson(req, ctx.config.bodyLimitBytes)
  if (!body.ok) {
    sendJson(res, body.status, { error: body.status === 413 ? 'body_too_large' : 'invalid_json' })
    return
  }

  const payload = body.value as {
    spaceId?: string
    prompt?: string
    currentDoc?: unknown
  } | null

  const spaceId = payload?.spaceId?.trim() ?? ''
  const prompt = payload?.prompt?.trim() ?? ''
  const token = tokenFrom(req, url)

  if (!SPACE_ID_PATTERN.test(spaceId)) {
    sendJson(res, 400, { error: 'invalid_space' })
    return
  }
  if (!prompt || prompt.length > 200) {
    sendJson(res, 400, { error: 'invalid_prompt' })
    return
  }
  if (!ctx.store.hasToken(spaceId, hashToken(token))) {
    sendJson(res, 401, { error: 'unauthorized' })
    return
  }

  const intent = classifyIntent(prompt)
  if (intent === 'action') {
    sendJson(res, 200, {
      intent,
      doc: null,
      cached: false,
      message: '这是一条状态或动作，不生成新屏',
    })
    return
  }

  let currentDoc: ScreenDoc | undefined
  if (intent === 'modify') {
    if (!payload?.currentDoc) {
      sendJson(res, 400, { error: 'invalid_doc', message: '修改屏幕需要先有一份当前文档' })
      return
    }
    const checked = validateDoc(payload.currentDoc, { origin: 'manual' })
    if (!checked.ok) {
      sendJson(res, 400, {
        error: 'invalid_doc',
        message: `当前屏幕文档不合法：${formatIssues(checked.issues)}`,
        issues: checked.issues,
      })
      return
    }
    currentDoc = checked.doc
  }

  const normalized = prompt.replace(/\s+/g, ' ')
  const key = [
    spaceId,
    AI_WHITELIST_VERSION,
    AI_CATALOG_HASH,
    hashKey(normalized),
    intent === 'modify' ? hashKey(JSON.stringify(currentDoc ?? null)) : '',
  ]
    .filter(Boolean)
    .join(':')

  const prepared = ctx.store.prepareAi(spaceId, key, {
    perMinute: ctx.config.ai.perMinute,
    perDay: ctx.config.ai.perDay,
  })

  if (prepared.status === 'rate_limited') {
    sendJson(res, 429, { error: 'rate_limited', reason: prepared.reason })
    return
  }

  if (prepared.status === 'cached') {
    const cached = validateDoc(prepared.doc, { origin: 'ai' })
    if (cached.ok) {
      sendJson(res, 200, {
        intent,
        doc: cached.doc,
        title: cached.doc.title,
        cached: true,
      })
      return
    }
  }

  let doc: ScreenDoc

  if (intent === 'modify' && currentDoc) {
    const first = await requestCompletion(
      ctx.config,
      buildPatchMessages(prompt, currentDoc),
      mockPatchRaw(prompt, currentDoc),
    )
    if (!first.ok) {
      const mapped = aiError(first.error)
      sendJson(res, mapped.status, { error: mapped.code })
      return
    }

    let patched = patchDslText(currentDoc, first.raw)
    if (!patched.ok) {
      const repair = await requestCompletion(
        ctx.config,
        buildPatchRepairMessages(prompt, currentDoc, first.raw, formatIssues(patched.issues)),
        mockPatchRaw(prompt, currentDoc),
      )
      if (!repair.ok) {
        const mapped = aiError(repair.error)
        sendJson(res, mapped.status, { error: mapped.code })
        return
      }
      patched = patchDslText(currentDoc, repair.raw)
    }

    if (!patched.ok) {
      invalidDoc(res, patched.issues)
      return
    }
    doc = patched.doc
  } else {
    const first = await requestCompletion(
      ctx.config,
      buildCompileMessages(prompt),
      mockCompileRaw(prompt),
    )
    if (!first.ok) {
      const mapped = aiError(first.error)
      sendJson(res, mapped.status, { error: mapped.code })
      return
    }

    const docId = `scr_ai_${hashKey(`${spaceId}:${normalized}`)}`
    let compiled = compileDslText(first.raw, { origin: 'ai', id: docId })
    if (!compiled.ok) {
      const repair = await requestCompletion(
        ctx.config,
        buildRepairMessages(prompt, first.raw, formatIssues(compiled.issues)),
        mockCompileRaw(prompt),
      )
      if (!repair.ok) {
        const mapped = aiError(repair.error)
        sendJson(res, mapped.status, { error: mapped.code })
        return
      }
      compiled = compileDslText(repair.raw, { origin: 'ai', id: docId })
    }

    if (!compiled.ok) {
      invalidDoc(res, compiled.issues)
      return
    }
    doc = compiled.doc
  }

  ctx.store.completeAi(spaceId, key, doc)

  sendJson(res, 200, {
    intent,
    doc,
    title: doc.title,
    cached: false,
    remaining: prepared.status === 'ok' ? prepared.remaining : undefined,
  })
}
