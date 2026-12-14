import { localDateKey } from './dates'
import type { PerfTier } from './spec/types'

/**
 * 照片墙（与 album 区分）：多图网格 + 相框 + 说明文字。
 * 照片副本只存本机（D043），文档只保存 albumId 与排版 props。
 */
export interface PhotoWallConfig {
  albumId: string
  maxPhotos: number
  columns: number
  gap: 'none' | 'sm' | 'md'
  fit: 'cover' | 'contain'
  showCaption: boolean
  mode: 'fixed' | 'daily'
  emptyText: string
}

export interface PhotoWallAsset {
  id: string
  name: string
  caption?: string
  createdAt?: number
}

export interface PhotoWallSelection {
  id: string
  albumId: string
  assetIds: string[]
  updatedAt: number
}

export interface PhotoWallPolicy {
  maxPhotos: number
  columns: 2 | 3
  showCaption: boolean
  gap: 'none' | 'sm' | 'md'
  daily: boolean
}

export function photoWallPolicy(config: PhotoWallConfig, perfTier: PerfTier): PhotoWallPolicy {
  const low = perfTier === 'low'
  return {
    maxPhotos: low ? Math.min(2, config.maxPhotos) : config.maxPhotos,
    columns: low || config.columns !== 3 ? 2 : 3,
    showCaption: low ? false : config.showCaption,
    gap: config.gap,
    daily: config.mode === 'daily',
  }
}

function dayNumber(now: number): number {
  const [year, month, day] = localDateKey(now).split('-').map(Number)
  return Math.floor(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1) / 86_400_000)
}

/**
 * 固定模式按选择顺序；每日模式按本地日期确定性轮换，
 * 不建定时器，跨日只由 clockSource 的日边界触发重渲染。
 */
export function resolvePhotoWallAssets<T extends PhotoWallAsset>(
  assets: T[],
  selection: PhotoWallSelection | null,
  config: PhotoWallConfig,
  perfTier: PerfTier,
  now: number,
): T[] {
  if (assets.length === 0) return []
  const policy = photoWallPolicy(config, perfTier)
  const index = new Map(assets.map((asset) => [asset.id, asset]))
  const ordered: T[] = []
  const seen = new Set<string>()

  for (const id of selection?.assetIds ?? []) {
    const asset = index.get(id)
    if (asset && !seen.has(id)) {
      ordered.push(asset)
      seen.add(id)
    }
  }
  for (const asset of assets) {
    if (!seen.has(asset.id)) ordered.push(asset)
  }

  const limit = Math.min(ordered.length, policy.maxPhotos)
  if (policy.daily && ordered.length > limit) {
    const start = dayNumber(now) % ordered.length
    return Array.from({ length: limit }, (_, offset) => ordered[(start + offset) % ordered.length])
  }
  return ordered.slice(0, limit)
}

export function clampSelectionIds(ids: string[], maxPhotos: number): string[] {
  const unique: string[] = []
  for (const id of ids) {
    if (!unique.includes(id)) unique.push(id)
  }
  return unique.slice(0, Math.min(9, Math.max(2, maxPhotos)))
}

export function photoCaption(asset: PhotoWallAsset): string {
  return (asset.caption || asset.name || '').slice(0, 12)
}
