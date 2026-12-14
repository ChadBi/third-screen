import type { PerfTier } from './spec/types'

export const CAROUSEL_MIN_SEC = 5
export const CAROUSEL_MAX_SEC = 3600
export const CAROUSEL_LOW_MIN_SEC = 10

/** D047：轮播 5–3600 秒；低配下限 10 秒，中端间隔翻倍。非法值按边界收敛，不抛错。 */
export function resolveCarouselInterval(value: number, perfTier: PerfTier): number {
  const min = perfTier === 'low' ? CAROUSEL_LOW_MIN_SEC : CAROUSEL_MIN_SEC
  const rounded = Number.isFinite(value) ? Math.round(value) : min
  const clamped = Math.min(CAROUSEL_MAX_SEC, Math.max(min, rounded))
  return perfTier === 'mid' ? Math.min(CAROUSEL_MAX_SEC, clamped * 2) : clamped
}

/**
 * 确定性洗牌：同一组 id 与种子得到同一顺序，避免刷新后照片顺序漂移；
 * 同时保证不会连续重复同一张（ALB-04）。
 */
export function shuffleIds(ids: readonly string[], seed: number): string[] {
  const result = [...ids]
  let state = seed >>> 0
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = result[index]
    result[index] = result[swap]
    result[swap] = current
  }

  for (let index = 1; index < result.length; index += 1) {
    if (result[index] !== result[index - 1]) continue
    const swap = result.findIndex((item, offset) => offset > index && item !== result[index - 1])
    if (swap >= 0) {
      const current = result[index]
      result[index] = result[swap]
      result[swap] = current
    }
  }

  return result
}

export function nextCarouselIndex(index: number, length: number): number {
  if (length <= 0) return 0
  return (index + 1) % length
}
