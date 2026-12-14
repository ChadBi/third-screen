import { useCallback, useEffect, useState } from 'react'
import {
  idbDelete,
  idbGet,
  idbGetAll,
  idbGetByKeys,
  idbPut,
  isMemoryMode,
  newId,
  notifyStore,
  subscribeStore,
} from './idb'
import type { DataStatus } from './idb'

/** 照片副本只存本机 IndexedDB；props 里永远只有 albumId（D043）。 */
export interface AlbumAssetRecord {
  id: string
  albumId: string
  name: string
  caption: string
  blob: Blob
  thumb: Blob
  width: number
  height: number
  bytes: number
  createdAt: number
  /** local = 本机导入；shared = 控制端「发送到屏幕」经局域网上屏（D083）。 */
  source?: 'local' | 'shared'
  /** 接收端用内容哈希去重，避免同一张照片重复占空间。 */
  sha256?: string
}

export interface AlbumRecord {
  id: string
  assetIds: string[]
  updatedAt: number
}

export const ALBUM_MAX_BYTES = 20 * 1024 * 1024
const MAX_EDGE = 1280
const THUMB_EDGE = 320

async function drawToBlob(
  source: ImageBitmap,
  maxEdge: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height))
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas context unavailable')
  context.drawImage(source, 0, 0, width, height)

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.8)
  })
  if (!blob) throw new Error('image encode failed')
  return { blob, width, height }
}

/** 导入即降采样：长边 ≤1280 + 320 缩略图，避免旧机解码爆内存（ALB-01）。 */
async function preparePhoto(file: File): Promise<{
  blob: Blob
  thumb: Blob
  width: number
  height: number
}> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return { blob: file, thumb: file, width: 0, height: 0 }
  }

  const bitmap = await createImageBitmap(file)
  try {
    const full = await drawToBlob(bitmap, MAX_EDGE)
    const thumb = await drawToBlob(bitmap, THUMB_EDGE)
    return { blob: full.blob, thumb: thumb.blob, width: full.width, height: full.height }
  } finally {
    bitmap.close()
  }
}

async function loadAlbumRecord(albumId: string): Promise<AlbumRecord> {
  const existing = await idbGet<AlbumRecord>('albums', albumId)
  return existing ?? { id: albumId, assetIds: [], updatedAt: Date.now() }
}

export async function loadAlbumAssets(albumId: string): Promise<AlbumAssetRecord[]> {
  const album = await loadAlbumRecord(albumId)
  if (album.assetIds.length === 0) return []
  // 只按相册引用的 id 读取，避免把其它相册的整块 Blob 也读进内存。
  const assets = await idbGetByKeys<AlbumAssetRecord>('assets', album.assetIds)
  const index = new Map(assets.map((asset) => [asset.id, asset]))
  return album.assetIds
    .map((id) => index.get(id))
    .filter((asset): asset is AlbumAssetRecord => Boolean(asset))
}

export interface ImportResult {
  imported: number
  failed: number
}

export async function importAlbumPhotos(albumId: string, files: File[]): Promise<ImportResult> {
  const album = await loadAlbumRecord(albumId)
  let imported = 0
  let failed = 0

  for (const file of files) {
    if (!file.type.startsWith('image/')) {
      failed += 1
      continue
    }
    try {
      const prepared = await preparePhoto(file)
      const record: AlbumAssetRecord = {
        id: newId('asset'),
        albumId,
        name: file.name.slice(0, 40),
        caption: file.name.replace(/\.[^.]+$/, '').slice(0, 20),
        blob: prepared.blob,
        thumb: prepared.thumb,
        width: prepared.width,
        height: prepared.height,
        bytes: prepared.blob.size,
        createdAt: Date.now(),
        source: 'local',
      }
      await idbPut('assets', record)
      album.assetIds.push(record.id)
      imported += 1
    } catch {
      failed += 1
    }
  }

  album.updatedAt = Date.now()
  await idbPut('albums', album)
  await pruneAlbum(album)
  notifyStore('assets')
  return { imported, failed }
}

/** 把一张照片追加进相册并写盘；导入与接收共用同一条写入路径。 */
export async function appendAlbumAsset(record: AlbumAssetRecord): Promise<void> {
  const album = await loadAlbumRecord(record.albumId)
  await idbPut('assets', record)
  if (!album.assetIds.includes(record.id)) album.assetIds.push(record.id)
  album.updatedAt = Date.now()
  await idbPut('albums', album)
  await pruneAlbum(album)
  notifyStore('assets')
}

/** 接收端只补缩略图：主图已经是控制端压好的 1600px JPEG。 */
export async function makeThumbBlob(blob: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null
  try {
    const bitmap = await createImageBitmap(blob)
    try {
      const thumb = await drawToBlob(bitmap, THUMB_EDGE)
      return thumb.blob
    } finally {
      bitmap.close()
    }
  } catch {
    return null
  }
}

/** 超 20 MB 时按最旧优先淘汰；当前照片没有单独保护，M1 先保证不写满。 */
async function pruneAlbum(album: AlbumRecord): Promise<void> {
  const assets = await idbGetByKeys<AlbumAssetRecord>('assets', album.assetIds)
  const owned = album.assetIds
    .map((id) => assets.find((asset) => asset.id === id))
    .filter((asset): asset is AlbumAssetRecord => Boolean(asset))
  let total = owned.reduce((sum, asset) => sum + asset.bytes, 0)
  if (total <= ALBUM_MAX_BYTES) return

  const oldest = [...owned].sort((left, right) => left.createdAt - right.createdAt)
  for (const asset of oldest) {
    if (total <= ALBUM_MAX_BYTES) break
    await idbDelete('assets', asset.id)
    album.assetIds = album.assetIds.filter((id) => id !== asset.id)
    total -= asset.bytes
  }
  album.updatedAt = Date.now()
  await idbPut('albums', album)
}

export async function removeAlbumAsset(albumId: string, assetId: string): Promise<void> {
  const album = await loadAlbumRecord(albumId)
  album.assetIds = album.assetIds.filter((id) => id !== assetId)
  album.updatedAt = Date.now()
  await idbPut('albums', album)
  await idbDelete('assets', assetId)
  // 空间共享照片带内容哈希回执；照片删掉后回执也要清，否则重发会被当成"已存在"。
  const receipts = await idbGetAll<{ id: string; assetId?: string }>('photoReceipts')
  for (const receipt of receipts) {
    if (receipt.assetId === assetId) await idbDelete('photoReceipts', receipt.id)
  }
  notifyStore('assets')
  notifyStore('photoReceipts')
}

export interface AlbumAssetsState {
  assets: AlbumAssetRecord[]
  status: DataStatus
  persistent: boolean
}

export function useAlbumAssets(albumId: string): AlbumAssetsState {
  const [assets, setAssets] = useState<AlbumAssetRecord[]>([])
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      setAssets(await loadAlbumAssets(albumId))
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [albumId])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('assets', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  return { assets, status, persistent: !isMemoryMode() }
}

/** 只在 renderer 里用：成对创建与 revoke object URL。 */
/** 相册一次只显示一张：只给当前照片建 URL，切图即 revoke，避免长期占着整组 Blob。 */
export function useAssetUrl(asset: AlbumAssetRecord | null): string {
  const [url, setUrl] = useState('')

  useEffect(() => {
    if (!asset) {
      setUrl('')
      return
    }
    const next = URL.createObjectURL(asset.blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [asset])

  return url
}

export function useAssetUrls(assets: AlbumAssetRecord[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    const next: Record<string, string> = {}
    for (const asset of assets) next[asset.id] = URL.createObjectURL(asset.blob)
    setUrls(next)
    return () => {
      for (const url of Object.values(next)) URL.revokeObjectURL(url)
    }
  }, [assets])

  return urls
}

export function useThumbUrls(assets: AlbumAssetRecord[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    const next: Record<string, string> = {}
    for (const asset of assets) next[asset.id] = URL.createObjectURL(asset.thumb)
    setUrls(next)
    return () => {
      for (const url of Object.values(next)) URL.revokeObjectURL(url)
    }
  }, [assets])

  return urls
}
