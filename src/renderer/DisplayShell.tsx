import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { breakpointFor } from '../core/layout/resolve'
import type { PerfTier, ScreenDoc } from '../core/spec/types'
import { buildThemeCss, DENSITY_SCALE, themeById } from '../core/theme/themes'
import { LayoutRenderer } from './LayoutRenderer'
import { WidgetRuntimeProvider } from './runtime'
import type { WidgetRuntime } from './runtime'

const THEME_CSS = buildThemeCss()

type ThemeVars = CSSProperties & {
  '--font-scale'?: string
  '--density'?: string
  '--accent'?: string
  '--night-shift-x'?: string
  '--night-shift-y'?: string
}

interface DisplayShellProps {
  doc: ScreenDoc
  perfTier: PerfTier
  showPresent?: boolean
  runtime?: WidgetRuntime
  className?: string
  /** 预览框用：覆盖容器内的 --fsu，让缩略图按自身宽度缩放而不是整页视口。 */
  style?: CSSProperties
  /** 夜间守护的防烧屏位移；null 表示不动，避免白拿一个合成层。 */
  nightShift?: { x: number; y: number } | null
  children?: ReactNode
}

interface ContainerSize {
  width: number
  height: number
}

/** 容器断点：优先 ResizeObserver，旧 WebView 缺能力时退回窗口尺寸。 */
function useContainerSize(ref: RefObject<HTMLDivElement | null>): ContainerSize {
  const [size, setSize] = useState<ContainerSize>(() => ({
    width: typeof window === 'undefined' ? 720 : window.innerWidth,
    height: typeof window === 'undefined' ? 1280 : window.innerHeight,
  }))

  useEffect(() => {
    const element = ref.current
    if (!element) return

    const measure = () => {
      setSize({ width: element.clientWidth, height: element.clientHeight })
    }
    measure()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }

    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])

  return size
}

/**
 * 显示端外壳：主题只改根节点 data-theme，密度只改两个 CSS 变量，
 * 布局由 LayoutRenderer 接管，四槽硬编码不再参与渲染。
 */
export function DisplayShell({
  doc,
  perfTier,
  showPresent = false,
  runtime,
  className,
  style: overrideStyle,
  nightShift = null,
  children,
}: DisplayShellProps) {
  const ref = useRef<HTMLDivElement>(null)
  const size = useContainerSize(ref)
  const theme = themeById(doc.theme.id)
  const density = DENSITY_SCALE[doc.density]

  const style: ThemeVars = {
    '--font-scale': String(doc.fontScale * density.font),
    '--density': String(density.space),
    ...(overrideStyle as ThemeVars | undefined),
  }
  if (doc.theme.accent) style['--accent'] = doc.theme.accent
  if (nightShift) {
    style['--night-shift-x'] = `${nightShift.x}px`
    style['--night-shift-y'] = `${nightShift.y}px`
  }

  return (
    <div
      ref={ref}
      className={`display-root relative h-full w-full select-none overflow-hidden bg-[var(--bg)] text-[var(--text)] ${className ?? ''}`}
      data-theme={doc.theme.id}
      data-density={doc.density}
      data-perf={perfTier}
      data-w={breakpointFor(size.width)}
      data-low-power={perfTier === 'low' ? 'true' : 'false'}
      data-appearance={theme?.appearance ?? 'dark'}
      data-night-shift={nightShift ? 'true' : 'false'}
      style={style}
    >
      <style>{THEME_CSS}</style>
      <WidgetRuntimeProvider
        runtime={
          runtime ?? {
            now: Date.now(),
            perfTier,
            mode: 'display',
            canWrite: true,
            feed: [],
            silent: false,
            urgentCount: 0,
            screenId: doc.id,
          }
        }
      >
        <LayoutRenderer
          doc={doc}
          width={size.width}
          height={size.height}
          perfTier={perfTier}
          showPresent={showPresent}
        />
      </WidgetRuntimeProvider>
      {children}
    </div>
  )
}
