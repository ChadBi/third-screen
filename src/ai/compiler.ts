import type { CompileOptions, CompileResult } from '../core/dsl/compile'
import { compileDsl } from '../core/dsl/compile'
import { applyPatch } from '../core/dsl/patch'
import type { PatchOp, PatchResult } from '../core/dsl/patch'
import type { ScreenDoc } from '../core/spec/types'
import { extractJsonText } from './parse'

/** L1：剥离围栏并解析 JSON；失败不进入结构校验。 */
export function compileDslText(raw: string, options: CompileOptions = {}): CompileResult {
  const json = extractJsonText(raw)
  if (!json) {
    return { ok: false, issues: [{ layer: 'json', path: [], message: '模型没有返回 JSON 对象' }] }
  }

  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return { ok: false, issues: [{ layer: 'json', path: [], message: '模型返回的 JSON 无法解析' }] }
  }

  return compileDsl(value, options)
}

/** 修改类请求：只接受受限 patch，应用后仍走完整六层校验。 */
export function patchDslText(doc: ScreenDoc, raw: string): PatchResult {
  const json = extractJsonText(raw)
  if (!json) {
    return { ok: false, issues: [{ layer: 'json', path: [], message: '模型没有返回 JSON patch' }] }
  }

  let ops: unknown
  try {
    ops = JSON.parse(json)
  } catch {
    return { ok: false, issues: [{ layer: 'json', path: [], message: 'patch JSON 无法解析' }] }
  }

  const list = Array.isArray(ops) ? ops : (ops as { ops?: unknown }).ops
  if (!Array.isArray(list)) {
    return { ok: false, issues: [{ layer: 'json', path: [], message: 'patch 必须是数组' }] }
  }

  return applyPatch(doc, list as PatchOp[], { origin: 'ai' })
}
