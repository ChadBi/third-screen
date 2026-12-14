import { useEffect, useRef, useState } from 'react'
import { clampPage, notebookIndicator, paginateText } from '../core/notebook'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useNotebook } from '../data/client/notebooks'
import { notebookManifest } from './notebook/manifest'
import type { NotebookConfig } from './notebook/manifest'

/** 与 CalendarWidget / AlbumWidget 一致的手势阈值。 */
const SWIPE_THRESHOLD = 48

interface NotebookWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  canWrite: boolean
  mode: 'display' | 'control'
}

export function NotebookWidget(input: NotebookWidgetProps) {
  const parsed = notebookManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="记事本配置无效" />
  return <NotebookContent {...input} value={parsed.data} />
}

function NotebookContent({
  value,
  perfTier,
  mode,
}: NotebookWidgetProps & { value: NotebookConfig }) {
  const low = perfTier === 'low'
  const { text, status } = useNotebook(value.notebookId, value.title)
  const pages = paginateText(text, value.pageSize)
  const [page, setPage] = useState(0)
  const swipeStart = useRef<number | null>(null)

  useEffect(() => {
    setPage((current) => clampPage(current, pages.length))
  }, [pages.length])

  if (status === 'loading') return <Hint text="正在读取" />

  if (pages.length === 0) {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-[1vh]">
        <p style={{ fontSize: 'calc(2.9 * var(--fsu) * var(--font-scale, 1))' }}>
          {value.emptyText || '还没有内容'}
        </p>
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.5 * var(--fsu))' }}>
          {mode === 'display' ? '在控制端写下第一句' : '在下方写下第一句'}
        </p>
      </div>
    )
  }

  const current = pages[clampPage(page, pages.length)]
  const flip = value.mode === 'flip'
  const move = (delta: number) => {
    if (!flip) return
    setPage((index) => clampPage(index + delta, pages.length))
  }

  return (
    <div
      className="flex h-full w-full min-w-0 flex-col"
      onTouchStart={(event) => {
        swipeStart.current = flip ? (event.touches[0]?.clientX ?? null) : null
      }}
      onTouchEnd={(event) => {
        const from = swipeStart.current
        swipeStart.current = null
        if (from === null || !flip) return
        const to = event.changedTouches[0]?.clientX ?? from
        if (Math.abs(to - from) < SWIPE_THRESHOLD) return
        move(to < from ? 1 : -1)
      }}
    >
      {value.showTitle && value.title ? (
        <p
          className="truncate pb-[1vh] font-medium"
          style={{ fontSize: 'calc(3.1 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {value.title.slice(0, 20)}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <p
          className="whitespace-pre-wrap break-words leading-relaxed"
          style={{
            fontSize: 'calc(2.9 * var(--fsu) * var(--font-scale, 1))',
            transition: flip && !low ? 'opacity 160ms linear' : 'none',
          }}
        >
          {current}
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 pt-[1vh]">
        {flip ? (
          <button
            type="button"
            onClick={() => move(-1)}
            disabled={page <= 0}
            aria-label="上一页"
            className="flex min-h-[2.4em] min-w-[2.4em] items-center justify-center rounded-full text-[var(--muted)] disabled:opacity-30"
            style={{ fontSize: 'calc(2.4 * var(--fsu))' }}
          >
            <svg viewBox="0 0 16 16" className="size-[1em]" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M10 3 5 8l5 5" />
            </svg>
          </button>
        ) : (
          <span />
        )}

        {value.showPageIndicator ? (
          <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.4 * var(--fsu))' }}>
            {notebookIndicator(page, pages.length)}
          </p>
        ) : null}

        {flip ? (
          <button
            type="button"
            onClick={() => move(1)}
            disabled={page >= pages.length - 1}
            aria-label="下一页"
            className="flex min-h-[2.4em] min-w-[2.4em] items-center justify-center rounded-full text-[var(--muted)] disabled:opacity-30"
            style={{ fontSize: 'calc(2.4 * var(--fsu))' }}
          >
            <svg viewBox="0 0 16 16" className="size-[1em]" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M6 3l5 5-5 5" />
            </svg>
          </button>
        ) : (
          <span />
        )}
      </div>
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
