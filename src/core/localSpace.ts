/**
 * 本机空间识别（控制端 IA v2 走查 P0）。
 * 空间注册表落地前，一台设备只有一个本机空间；`createLocalSpace()` 会重建
 * `DEFAULT_SPACE_ID` 并清空文档，所以入口必须先判断「已有空间会被覆盖」。
 * 纯函数，不碰 localStorage，由调用方读原始字符串传进来。
 */

export interface ExistingLocalSpace {
  name: string
  /** 屏上组件数，用于确认文案说清楚会清掉什么。 */
  blocks: number
  /** 留言/在场等事件条数；私密事件不计入。 */
  events: number
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function readName(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : '本机空间'
}

function countOf(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

/** 解析本机快照（`third-screen:snapshot:v1:<id>`）；拿不到空间 id 时返回 null。 */
export function parseLocalSpaceSnapshot(raw: string | null): ExistingLocalSpace | null {
  if (!raw) return null
  try {
    const parsed = asRecord(JSON.parse(raw))
    const space = asRecord(parsed?.space)
    if (!space || typeof space.id !== 'string' || !space.id) return null

    const spec = asRecord(parsed?.spec)
    return {
      name: readName(space.name),
      blocks: countOf(spec?.blocks),
      events: countOf(parsed?.events),
    }
  } catch {
    return null
  }
}

/** 解析本机屏文档（`third-screen:doc:v1:<id>`）：快照缺失但文档还在时也算已有空间。 */
export function parseLocalSpaceDoc(raw: string | null): ExistingLocalSpace | null {
  if (!raw) return null
  try {
    const parsed = asRecord(JSON.parse(raw))
    if (!parsed || typeof parsed.version !== 'string') return null
    return {
      name: readName(parsed.title),
      blocks: countOf(parsed.blocks),
      events: 0,
    }
  } catch {
    return null
  }
}

/** 二次确认文案：写清楚会被清掉的东西，不用“将清空”这种笼统说法。 */
export function describeLocalSpaceReset(space: ExistingLocalSpace): string {
  if (space.blocks === 0 && space.events === 0) {
    return `这台手机只有一个本机空间，继续会重建「${space.name}」：空间名与外观会重置，撤销不了。`
  }

  const content =
    space.events > 0
      ? `屏上 ${space.blocks} 个组件与 ${space.events} 条留言`
      : `屏上 ${space.blocks} 个组件`
  return `这台手机只有一个本机空间，继续会重建「${space.name}」：${content}会被清空，撤销不了。`
}
