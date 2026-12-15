import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

/** 令牌与配对码只在这里生成；令牌落库前一律转成哈希。 */
export function randomHex(bytes: number): string {
  return randomBytes(bytes).toString('hex')
}

export function randomSixDigitCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** 常量时间比较，避免通过响应时间推断令牌或哈希。 */
export function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export const SPACE_ID_PATTERN = /^[a-z0-9]{8,32}$/
export const CODE_PATTERN = /^\d{6}$/

/** 令牌长度口径与前端、旧 Cloudflare 版一致：32–128 字符。 */
export function isTokenShape(token: string): boolean {
  return token.length >= 32 && token.length <= 128
}
