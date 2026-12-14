import { useEffect, useMemo, useState } from 'react'
import { photoCaption, photoWallPolicy, resolvePhotoWallAssets } from '../core/photoWall'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useAlbumAssets, useAssetUrls, useThumbUrls } from '../data/client/albums'
import { usePhotoWallSelection } from '../data/client/photoWall'
import { photoWallManifest } from './photo-wall/manifest'
import type { PhotoWallProps } from './photo-wall/manifest'

interface PhotoWallWidgetProps {
  props: WidgetProps
  role: LayoutRole
  size?: SizeClass
  perfTier: PerfTier
  mode: 'display' | 'control'
  now: number
}

export function PhotoWallWidget(input: PhotoWallWidgetProps) {
  const parsed = photoWallManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="照片墙配置无效" />
  return <PhotoWallContent {...input} value={parsed.data} />
}

function PhotoWallContent({
  value,
  perfTier,
  mode,
  now,
}: PhotoWallWidgetProps & { value: PhotoWallProps }) {
  const { assets, status } = useAlbumAssets(value.albumId)
  const { selection } = usePhotoWallSelection(value.albumId)
  const fullUrls = useAssetUrls(assets)
  const thumbUrls = useThumbUrls(assets)
  const [failed, setFailed] = useState<Set<string>>(() => new Set())
  const low = perfTier === 'low'

  useEffect(() => {
    setFailed(new Set())
  }, [value.albumId])

  const policy = photoWallPolicy(value, perfTier)
  const photos = useMemo(
    () => resolvePhotoWallAssets(assets, selection, value, perfTier, now),
    [assets, selection, value, perfTier, now],
  )
  const usable = photos.filter((asset) => !failed.has(asset.id))

  if (status === 'loading') return <div className="h-full w-full bg-[var(--surface)]" aria-hidden="true" />
  if (status === 'error') return <Hint text="这台设备暂时读不到照片" />

  if (usable.length === 0) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-[0.8vh] bg-[var(--surface)] px-[4%] text-center">
        <p style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}>
          {value.emptyText || '还没有照片'}
        </p>
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2 * var(--fsu))' }}>
          {mode === 'display' ? '照片只在原设备' : '在下方选择照片'}
        </p>
      </div>
    )
  }

  return (
    <div
      className="grid h-full w-full min-w-0 overflow-hidden"
      style={{
        gridTemplateColumns: `repeat(${policy.columns}, minmax(0, 1fr))`,
        gap: `calc(var(--space-${policy.gap}) * var(--density, 1))`,
      }}
    >
      {usable.map((asset) => {
        const url = low ? thumbUrls[asset.id] : fullUrls[asset.id] || thumbUrls[asset.id]
        const caption = photoCaption(asset)

        return (
          <figure
            key={asset.id}
            className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[var(--space-sm)] bg-[var(--bg)]"
          >
            {url ? (
              <img
                src={url}
                alt={caption}
                className="min-h-0 w-full flex-1"
                style={{
                  objectFit: value.fit,
                  transition: low ? 'none' : 'opacity 280ms linear',
                }}
                decoding="async"
                loading="lazy"
                onError={() => {
                  setFailed((current) => new Set(current).add(asset.id))
                }}
              />
            ) : (
              <div className="min-h-0 flex-1 bg-[var(--surface)]" aria-hidden="true" />
            )}
            {policy.showCaption && caption ? (
              <figcaption
                className="truncate px-[4%] py-[2%] text-[var(--muted)]"
                style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}
              >
                {caption}
              </figcaption>
            ) : null}
          </figure>
        )
      })}
    </div>
  )
}

function Hint({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
