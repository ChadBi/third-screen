import { useCallback, useEffect, useState } from 'react'
import { clampSelectionIds } from '../../core/photoWall'
import type { PhotoWallSelection } from '../../core/photoWall'
import { idbGet, idbPut, isMemoryMode, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'

/**
 * 照片选择只存本机 IndexedDB（D043 / D053）：
 * 文档只有 albumId 与排版 props，另一台设备读不到选择，显示空态。
 */
export async function loadPhotoWallSelection(albumId: string): Promise<PhotoWallSelection | null> {
  return idbGet<PhotoWallSelection>('photoWallSelections', albumId)
}

export async function savePhotoWallSelection(
  albumId: string,
  assetIds: string[],
  maxPhotos: number,
): Promise<PhotoWallSelection> {
  const record: PhotoWallSelection = {
    id: albumId,
    albumId,
    assetIds: clampSelectionIds(assetIds, maxPhotos),
    updatedAt: Date.now(),
  }
  await idbPut('photoWallSelections', record)
  notifyStore('photoWallSelections')
  return record
}

export interface PhotoWallSelectionState {
  selection: PhotoWallSelection | null
  status: DataStatus
  persistent: boolean
  toggle: (assetId: string, maxPhotos: number) => Promise<void>
}

export function usePhotoWallSelection(albumId: string): PhotoWallSelectionState {
  const [selection, setSelection] = useState<PhotoWallSelection | null>(null)
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      setSelection(await loadPhotoWallSelection(albumId))
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [albumId])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('photoWallSelections', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  const toggle = useCallback(
    async (assetId: string, limit: number) => {
      const current = await loadPhotoWallSelection(albumId)
      const ids = current?.assetIds ?? []
      const next = ids.includes(assetId)
        ? ids.filter((id) => id !== assetId)
        : clampSelectionIds([...ids, assetId], limit)
      await savePhotoWallSelection(albumId, next, limit)
    },
    [albumId],
  )

  return { selection, status, persistent: !isMemoryMode(), toggle }
}
