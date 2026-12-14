import { useEffect, useMemo, useRef, useState } from 'react'
import { resolveCarouselInterval, shuffleIds } from '../core/album'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useAlbumAssets, useAssetUrls } from '../data/client/albums'
import { useCarousel, usePageVisible } from '../renderer/use-carousel'
import { albumManifest } from './album/manifest'
import type { AlbumConfig } from './album/manifest'

/** 与 CalendarWidget 一致的手势阈值，避免各组件各写一套数值。 */
const SWIPE_THRESHOLD = 48
/** 滑动后补发的 click 在 400ms 内忽略，防止一次滑动跳两张。 */
const SWIPE_CLICK_GUARD_MS = 400

interface AlbumWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  silent: boolean
  mode: 'display' | 'control'
}

export function AlbumWidget(input: AlbumWidgetProps) {
  const parsed = albumManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="相册配置无效" />
  return <AlbumContent {...input} value={parsed.data} />
}

function AlbumContent({
  value,
  perfTier,
  silent,
  mode,
}: AlbumWidgetProps & { value: AlbumConfig }) {

  const { assets, status } = useAlbumAssets(value.albumId)
  const urls = useAssetUrls(assets)
  const low = perfTier === 'low'
  const visible = usePageVisible()
  const [failed, setFailed] = useState<Set<string>>(() => new Set())
  const consecutive = useRef(0)
  const [broken, setBroken] = useState(false)
  // 手动切图的偏移量：只读屏端点按/滑动时 +1/-1，不改变定时轮播的相位（BUG-03）。
  const [manualStep, setManualStep] = useState(0)
  const swipeStart = useRef<number | null>(null)
  const lastGestureAt = useRef(0)

  useEffect(() => {
    setFailed(new Set())
    setManualStep(0)
    consecutive.current = 0
    setBroken(false)
  }, [value.albumId])

  const ordered = useMemo(() => {
    if (value.order === 'sequential' || assets.length <= 1) return assets
    const seed = value.albumId.split('').reduce((sum, char) => sum + char.charCodeAt(0), 17)
    const byId = new Map(assets.map((asset) => [asset.id, asset]))
    return shuffleIds(
      assets.map((asset) => asset.id),
      seed,
    )
      .map((id) => byId.get(id))
      .filter((asset): asset is (typeof assets)[number] => Boolean(asset))
  }, [assets, value.albumId, value.order])

  const usable = ordered.filter((asset) => !failed.has(asset.id))
  const interval = resolveCarouselInterval(value.intervalSec, perfTier)
  const paused =
    low || silent || !visible || value.mode !== 'carousel' || usable.length <= 1 || broken
  const autoIndex = useCarousel(usable.length, interval, paused)
  const index = usable.length > 0 ? (autoIndex + manualStep) % usable.length : 0
  const asset = usable[index]
  const url = asset ? urls[asset.id] : undefined

  if (status === 'loading') return <Surface />
  if (status === 'error') return <Hint text="这台设备暂时读不到照片" />
  if (usable.length === 0 || broken || !asset) {
    return <Empty text={value.emptyText} mode={mode} />
  }
  if (!url) return <Surface />

  const caption = (asset.caption || asset.name).slice(0, 20)

  // 只读屏端：点按下一张、左滑下一张、右滑上一张；低配同样可用（不依赖轮播）。
  const switchable = mode === 'display' && usable.length > 1
  const step = (delta: number) => {
    if (!switchable) return
    lastGestureAt.current = Date.now()
    setManualStep((current) => current + delta)
  }

  return (
    <div
      className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-[var(--surface)]"
      style={value.frame === 'hairline' ? { border: '1px solid var(--border)' } : undefined}
      onClick={() => {
        // 触摸滑动结束后浏览器还会补一次 click，这里挡掉避免连跳两张。
        if (Date.now() - lastGestureAt.current < SWIPE_CLICK_GUARD_MS) return
        step(1)
      }}
      onTouchStart={(event) => {
        swipeStart.current = event.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(event) => {
        const from = swipeStart.current
        swipeStart.current = null
        if (from === null) return
        const to = event.changedTouches[0]?.clientX ?? from
        if (Math.abs(to - from) < SWIPE_THRESHOLD) return
        step(to < from ? 1 : -1)
      }}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden bg-[var(--surface)]">
        <img
          key={asset.id}
          src={url}
          alt={caption}
          className="h-full w-full"
          style={{
            objectFit: value.fit,
            opacity: 1,
            transition: value.transition === 'fade' && !low ? 'opacity 280ms linear' : 'none',
          }}
          decoding="async"
          loading={index === 0 ? 'eager' : 'lazy'}
          fetchPriority={index === 0 ? 'high' : 'auto'}
          onLoad={() => {
            consecutive.current = 0
          }}
          onError={() => {
            consecutive.current += 1
            setFailed((current) => new Set(current).add(asset.id))
            if (consecutive.current >= 3) setBroken(true)
          }}
        />
      </div>

      {value.showCaption ? (
        <p
          className="truncate px-[2%] py-[1%] text-[var(--muted)]"
          style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {caption}
        </p>
      ) : null}
    </div>
  )
}

function Surface() {
  return <div className="h-full w-full bg-[var(--surface)]" aria-hidden="true" />
}

function Empty({ text, mode }: { text: string; mode: 'display' | 'control' }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-[1vh] bg-[var(--surface)] px-[4%] text-center">
      <p style={{ fontSize: 'calc(3 * var(--fsu) * var(--font-scale, 1))' }}>{text || '还没有照片'}</p>
      <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.6 * var(--fsu))' }}>
        {mode === 'display' ? '在控制端选择照片' : '在下方选择照片'}
      </p>
    </div>
  )
}

function Hint({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
