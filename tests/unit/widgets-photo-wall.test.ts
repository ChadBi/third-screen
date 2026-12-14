import { describe, expect, it } from 'vitest'
import { dataSourceById } from '../../src/core/data/sources'
import {
  clampSelectionIds,
  photoCaption,
  photoWallPolicy,
  resolvePhotoWallAssets,
} from '../../src/core/photoWall'
import type { PhotoWallConfig, PhotoWallSelection } from '../../src/core/photoWall'
import { photoWallManifest } from '../../src/widgets/photo-wall/manifest'

const NOW = new Date(2026, 11, 15, 9, 0, 0).getTime()

const ASSETS = Array.from({ length: 6 }, (_, index) => ({
  id: `asset-${index}`,
  name: `照片 ${index}`,
  caption: `说明 ${index}`,
}))

const CONFIG: PhotoWallConfig = {
  albumId: 'default',
  maxPhotos: 4,
  columns: 2,
  gap: 'sm',
  fit: 'cover',
  showCaption: false,
  mode: 'fixed',
  emptyText: '还没有照片',
}

function selection(ids: string[]): PhotoWallSelection {
  return { id: 'default', albumId: 'default', assetIds: ids, updatedAt: 1 }
}

describe('photo-wall 配置与注册', () => {
  it('张数、列数、间距与 strict props 符合规格', () => {
    const parsed = photoWallManifest.props.parse({})
    expect(parsed).toMatchObject({ maxPhotos: 4, columns: 2, gap: 'sm', mode: 'fixed' })
    expect(photoWallManifest.props.safeParse({ maxPhotos: 1 }).success).toBe(false)
    expect(photoWallManifest.props.safeParse({ maxPhotos: 10 }).success).toBe(false)
    expect(photoWallManifest.props.safeParse({ columns: 4 }).success).toBe(false)
    expect(photoWallManifest.props.safeParse({ fit: 'stretch' }).success).toBe(false)
    expect(photoWallManifest.props.safeParse({ html: '<img>' }).success).toBe(false)
  })

  it('复用本机 asset、cost=3 且声明图片成本', () => {
    expect(photoWallManifest.data).toEqual(['asset'])
    expect(dataSourceById('asset')?.privacy).toBe('local')
    expect(photoWallManifest.perf).toEqual({ cost: 3, timers: 'none', images: true })
    expect(photoWallManifest.roles).toEqual(['main'])
  })
})

describe('photo-wall 选图与低配', () => {
  it('按选择顺序取图，未选中的照片补足', () => {
    const picked = resolvePhotoWallAssets(ASSETS, selection(['asset-3', 'asset-1']), CONFIG, 'high', NOW)
    expect(picked.map((asset) => asset.id)).toEqual(['asset-3', 'asset-1', 'asset-0', 'asset-2'])
  })

  it('缺失的选中项被跳过，不显示破图占位', () => {
    const picked = resolvePhotoWallAssets(ASSETS, selection(['gone', 'asset-2']), CONFIG, 'high', NOW)
    expect(picked.map((asset) => asset.id)).toEqual(['asset-2', 'asset-0', 'asset-1', 'asset-3'])
  })

  it('低配最多 2 张、两列、关闭说明文字', () => {
    const policy = photoWallPolicy({ ...CONFIG, maxPhotos: 9, columns: 3, showCaption: true }, 'low')
    expect(policy).toMatchObject({ maxPhotos: 2, columns: 2, showCaption: false })
    const picked = resolvePhotoWallAssets(ASSETS, selection([]), { ...CONFIG, maxPhotos: 9 }, 'low', NOW)
    expect(picked).toHaveLength(2)
  })

  it('daily 模式按本地日期确定性轮换，不建定时器', () => {
    const day = resolvePhotoWallAssets(ASSETS, selection([]), { ...CONFIG, mode: 'daily' }, 'high', NOW)
    const again = resolvePhotoWallAssets(ASSETS, selection([]), { ...CONFIG, mode: 'daily' }, 'high', NOW)
    const tomorrow = resolvePhotoWallAssets(
      ASSETS,
      selection([]),
      { ...CONFIG, mode: 'daily' },
      'high',
      NOW + 86_400_000,
    )
    expect(day.map((asset) => asset.id)).toEqual(again.map((asset) => asset.id))
    expect(day.map((asset) => asset.id)).not.toEqual(tomorrow.map((asset) => asset.id))
    expect(day).toHaveLength(4)
  })

  it('选择去重并限制在 2–9 张', () => {
    const ids = Array.from({ length: 12 }, (_, index) => `a-${index}`)
    expect(clampSelectionIds(['a-0', 'a-0', 'a-1'], 4)).toEqual(['a-0', 'a-1'])
    expect(clampSelectionIds(ids, 20)).toHaveLength(9)
    expect(clampSelectionIds(ids, 1)).toHaveLength(2)
  })

  it('说明文字不超过 12 字', () => {
    expect(photoCaption({ id: 'a', name: 'x'.repeat(20) })).toHaveLength(12)
    expect(photoCaption({ id: 'a', name: '文件名', caption: '海边的下午' })).toBe('海边的下午')
  })

  it('没有照片时返回空列表，不伪造占位', () => {
    expect(resolvePhotoWallAssets([], selection([]), CONFIG, 'high', NOW)).toEqual([])
  })

  it('daily 模式在选择顺序基础上轮换，不重排选择', () => {
    const picked = resolvePhotoWallAssets(
      ASSETS,
      selection(['asset-5', 'asset-2']),
      { ...CONFIG, mode: 'daily', maxPhotos: 4 },
      'high',
      NOW,
    )
    expect(picked).toHaveLength(4)
    expect(picked.every((asset) => ASSETS.some((item) => item.id === asset.id))).toBe(true)
  })

  it('选择顺序稳定且去重', () => {
    expect(clampSelectionIds(['b', 'a', 'b', 'c'], 4)).toEqual(['b', 'a', 'c'])
  })
})
