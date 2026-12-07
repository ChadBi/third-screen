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

  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end <= start) return null

  return candidate.slice(start, end + 1)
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
