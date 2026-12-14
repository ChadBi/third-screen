import { useCallback, useEffect, useState } from 'react'
import type { PhotoMeta } from '../../core/photoTransfer'
import { appendAlbumAsset, makeThumbBlob, removeAlbumAsset } from './albums'
import type { AlbumAssetRecord } from './albums'
import { idbDelete, idbGet, idbGetAll, idbPut, isMemoryMode, newId, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'

/**
 * 显示端「空间共享照片」落库（D084 / 沿用 D043 只存本机）。
 * 收到并校验通过后才写 IndexedDB，用内容哈希去重；清理入口能单张删除。
 */
export interface SharedPhotoReceipt {
  /** sha256，同一张照片的幂等键。 */
  id: string
  assetId: string
  albumId: string
  name: string
  bytes: number
  width: number
  height: number
  receivedAt: number
}

export interface StorePhotoResult {
  stored: boolean
  assetId: string | null
}

export async function storeSharedPhoto(
  meta: PhotoMeta,
  bytes: Uint8Array,
): Promise<StorePhotoResult> {
  const existing = await idbGet<SharedPhotoReceipt>('photoReceipts', meta.sha256)
  if (existing) return { stored: false, assetId: existing.assetId }

  // 复制一份独立 ArrayBuffer：Blob 不接受 SharedArrayBuffer 视图。
  const blob = new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' })
  const thumb = (await makeThumbBlob(blob)) ?? blob

  const record: AlbumAssetRecord = {
    id: newId('asset'),
    albumId: meta.albumId,
    name: meta.name,
    caption: meta.caption,
    blob,
    thumb,
    width: meta.width,
    height: meta.height,
    bytes: blob.size,
    createdAt: Date.now(),
    source: 'shared',
    sha256: meta.sha256,
  }
  await appendAlbumAsset(record)

  const receipt: SharedPhotoReceipt = {
    id: meta.sha256,
    assetId: record.id,
    albumId: meta.albumId,
    name: meta.name,
    bytes: record.bytes,
    width: meta.width,
    height: meta.height,
    receivedAt: record.createdAt,
  }
  await idbPut('photoReceipts', receipt)
  notifyStore('photoReceipts')
  return { stored: true, assetId: record.id }
}

export async function loadSharedPhotos(): Promise<SharedPhotoReceipt[]> {
  const rows = await idbGetAll<SharedPhotoReceipt>('photoReceipts')
  return [...rows].sort((left, right) => right.receivedAt - left.receivedAt)
}

export async function deleteSharedPhoto(receipt: SharedPhotoReceipt): Promise<void> {
  await removeAlbumAsset(receipt.albumId, receipt.assetId)
  await idbDelete('photoReceipts', receipt.id)
  notifyStore('photoReceipts')
}

export interface SharedPhotosState {
  photos: SharedPhotoReceipt[]
  status: DataStatus
  persistent: boolean
  remove: (receipt: SharedPhotoReceipt) => Promise<void>
}

export function useSharedPhotos(): SharedPhotosState {
  const [photos, setPhotos] = useState<SharedPhotoReceipt[]>([])
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      setPhotos(await loadSharedPhotos())
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('photoReceipts', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  const remove = useCallback(async (receipt: SharedPhotoReceipt) => {
    await deleteSharedPhoto(receipt)
  }, [])

  return { photos, status, persistent: !isMemoryMode(), remove }
}
