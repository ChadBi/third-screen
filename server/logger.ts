import type { LogLevel } from './config'

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export interface Logger {
  debug(message: string, fields?: Record<string, unknown>): void
  info(message: string, fields?: Record<string, unknown>): void
  warn(message: string, fields?: Record<string, unknown>): void
  error(message: string, fields?: Record<string, unknown>): void
}

const SECRET_KEYS = /token|authorization|apikey|api_key|secret|password/i

/** 结构化日志：单行 JSON，敏感字段先脱敏再输出。 */
export function redact(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    out[key] = SECRET_KEYS.test(key) ? '[redacted]' : value
  }
  return out
}

export function createLogger(level: LogLevel): Logger {
  const threshold = ORDER[level]

  function write(next: LogLevel, message: string, fields?: Record<string, unknown>): void {
    if (ORDER[next] < threshold) return
    const line = JSON.stringify({
      level: next,
      time: new Date().toISOString(),
      scope: 'server',
      message,
      ...(fields ? redact(fields) : {}),
    })
    if (next === 'error') console.error(line)
    else console.log(line)
  }

  return {
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
  }
}
