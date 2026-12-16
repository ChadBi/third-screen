import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { PerfTier, ScreenDoc } from '../../core/spec/types'
import { DisplayShell } from '../../renderer/DisplayShell'
import type { WidgetRuntime } from '../../renderer/runtime'
import { cx } from './ui'

/**
 * 9:16 预览框。
 * 屏端的字号以 --fsu 为基准（真机是 1vw）；预览框按自身宽度换算 --fsu，
 * 这样桌面 240px 缩略图与手机 390px 屏的排版比例一致，不会因整页视口变宽而裁切。
 */
export function PreviewFrame({
  doc,
  perfTier = 'high',
  showPresent = false,
  runtime,
  className,
  label,
}: {
  doc: ScreenDoc
  perfTier?: PerfTier
  showPresent?: boolean
  runtime?: WidgetRuntime
  className?: string
  label?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return

    const measure = () => setWidth(element.clientWidth)
    measure()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }

    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const style: CSSProperties | undefined =
    width > 0 ? ({ '--fsu': `${width / 100}px` } as CSSProperties) : undefined

  return (
    <div
      ref={ref}
      aria-label={label}
      // 1px 边框：9:16 比例框在深色底上原本没有边界，桌面上分不清预览到哪（走查 P1-2）。
      className={cx(
        'overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]',
        className,
      )}
      style={{ aspectRatio: '9 / 16' }}
    >
      <DisplayShell
        doc={doc}
        perfTier={perfTier}
        showPresent={showPresent}
        runtime={runtime}
        className="h-full"
        style={style}
      />
    </div>
  )
}
