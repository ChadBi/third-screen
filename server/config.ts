import { resolve } from 'node:path'

/** 单机服务端的全部可调参数；只从环境变量读取，密钥永不落盘到仓库。 */
export interface ServerConfig {
  host: string
  port: number
  /** SQLite 文件所在目录；Docker 下挂载为持久卷。 */
  dataDir: string
  dbFile: string
  /** 前端构建产物目录；同源托管，SPA 回退到 index.html。 */
  publicDir: string
  /** 额外放行的跨域来源（如 Capacitor 的 https://localhost）；同源始终放行。 */
  corsOrigins: string[]
  /** 位于 Caddy 之后时按 X-Forwarded-For 取真实 IP。 */
  trustProxy: boolean
  bodyLimitBytes: number
  apiRatePerMinute: number
  createRatePerMinute: number
  joinRatePerMinute: number
  logLevel: LogLevel
  ai: {
    baseUrl: string
    apiKey: string
    model: string
    mock: boolean
    perMinute: number
    perDay: number
  }
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

type Env = Record<string, string | undefined>

const LEVELS: LogLevel[] = ['debug', 'info', 'warn', 'error']

function readInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function readBool(value: string | undefined): boolean {
  return value === '1' || value === 'true'
}

/** 端口允许 0（让系统分配），其余数值必须为正。 */
function readPort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 8788
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65_535 ? parsed : 8788
}

function readLevel(value: string | undefined): LogLevel {
  return LEVELS.includes(value as LogLevel) ? (value as LogLevel) : 'info'
}

/**
 * 环境变量解析集中在纯函数里，单测可以传假 env；
 * 缺省值面向单机自建：默认 8788 端口、相对 data/dist 目录。
 */
export function loadConfig(env: Env = process.env): ServerConfig {
  const dataDir = resolve(env.DATA_DIR?.trim() || 'data')

  return {
    host: env.HOST?.trim() || '0.0.0.0',
    port: readPort(env.PORT),
    dataDir,
    dbFile: env.DB_FILE?.trim() || resolve(dataDir, 'third-screen.db'),
    publicDir: resolve(env.PUBLIC_DIR?.trim() || 'dist'),
    corsOrigins: (env.CORS_ORIGINS ?? '')
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    trustProxy: readBool(env.TRUST_PROXY),
    bodyLimitBytes: readInt(env.BODY_LIMIT_BYTES, 128 * 1024),
    apiRatePerMinute: readInt(env.API_RATE_PER_MIN, 300),
    createRatePerMinute: readInt(env.CREATE_RATE_PER_MIN, 10),
    joinRatePerMinute: readInt(env.JOIN_RATE_PER_MIN, 30),
    logLevel: readLevel(env.LOG_LEVEL),
    ai: {
      baseUrl: env.AI_BASE_URL?.trim().replace(/\/+$/, '') || '',
      apiKey: env.AI_API_KEY?.trim() || '',
      model: env.AI_MODEL?.trim() || '',
      // 与 Cloudflare 版一致：只有非生产环境才允许 mock。
      mock: readBool(env.AI_MOCK) && env.ENVIRONMENT !== 'production',
      perMinute: readInt(env.AI_RATE_PER_MIN, 20),
      perDay: readInt(env.AI_RATE_PER_DAY, 500),
    },
  }
}
