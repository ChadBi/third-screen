/**
 * 前端错误日志：只留最近 20 条，写 localStorage 方便屏端排查。
 * 不上传任何内容，避免把成员文本带到第三方。
 */
export interface LogEntry {
  id: string
  at: number
  scope: string
  message: string
  stack?: string
}

const LOG_KEY = 'third-screen:logs:v1'
const MAX_LOGS = 20

function newId(): string {
  return `log-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function readLogs(): LogEntry[] {
  try {
    const raw = localStorage.getItem(LOG_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is LogEntry => {
      if (typeof item !== 'object' || item === null) return false
      const entry = item as Partial<LogEntry>
      return typeof entry.at === 'number' && typeof entry.message === 'string'
    })
  } catch {
    return []
  }
}

export function logError(scope: string, error: unknown, detail?: string): void {
  const message = error instanceof Error ? error.message : String(error)
  const entry: LogEntry = {
    id: newId(),
    at: Date.now(),
    scope,
    message: message.slice(0, 300),
    stack: error instanceof Error ? error.stack?.slice(0, 1000) : detail?.slice(0, 1000),
  }

  console.error(`[${scope}]`, error)
  append(entry)
}

/** 记录一次非异常事件（例如壳侧渲染进程恢复）：与错误共用同一条本机环形日志。 */
export function logEvent(scope: string, message: string): void {
  append({ id: newId(), at: Date.now(), scope, message: message.slice(0, 300) })
}

function append(entry: LogEntry): void {
  try {
    const logs = [entry, ...readLogs()].slice(0, MAX_LOGS)
    localStorage.setItem(LOG_KEY, JSON.stringify(logs))
  } catch {
    // 存储不可用时只保留控制台日志
  }
}

export function clearLogs(): void {
  try {
    localStorage.removeItem(LOG_KEY)
  } catch {
    // 忽略
  }
}
