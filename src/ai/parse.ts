export type ParseResult =
  | { ok: true; value: unknown }
  | { ok: false; error: string }

/** 剥离 ```json 围栏，并容忍模型在 JSON 前后多说一两句。 */
export function extractJsonText(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = (fenced?.[1] ?? trimmed).trim()

  if (candidate.startsWith('{') && candidate.endsWith('}')) return candidate
  if (candidate.startsWith('[') && candidate.endsWith(']')) return candidate

  const objStart = candidate.indexOf('{')
  const objEnd = candidate.lastIndexOf('}')
  const arrStart = candidate.indexOf('[')
  const arrEnd = candidate.lastIndexOf(']')

  // patch 是数组；文档是对象。按最先出现的括号决定截取哪一段。
  if (objStart !== -1 && objEnd > objStart && (arrStart === -1 || objStart < arrStart)) {
    return candidate.slice(objStart, objEnd + 1)
  }
  if (arrStart !== -1 && arrEnd > arrStart) {
    return candidate.slice(arrStart, arrEnd + 1)
  }
  return null
}

export function parseCompiledSpec(raw: string): ParseResult {
  const json = extractJsonText(raw)
  if (!json) return { ok: false, error: '模型没有返回 JSON 对象' }

  try {
    return { ok: true, value: JSON.parse(json) }
  } catch {
    return { ok: false, error: '模型返回的 JSON 无法解析' }
  }
}
