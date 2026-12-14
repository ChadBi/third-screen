import type { CSSProperties } from 'react'
import { authorInitial, relativeTime } from '../core/board'
import type { BoardFeedItem } from '../core/board'
import { resolveCarouselInterval } from '../core/album'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useCarousel, usePageVisible } from '../renderer/use-carousel'
import { boardManifest } from './board/manifest'
import type { BoardConfig } from './board/manifest'

interface BoardWidgetProps {
  props: WidgetProps
  role: LayoutRole
  size?: SizeClass
  perfTier: PerfTier
  feed: BoardFeedItem[]
  now: number
  silent: boolean
  urgentCount: number
}

const LINE_CLAMP: CSSProperties = {
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 3,
  overflow: 'hidden',
}

export function BoardWidget(input: BoardWidgetProps) {
  const parsed = boardManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="信息板配置无效" />
  return <BoardContent {...input} value={parsed.data} />
}

function BoardContent({
  value,
  role,
  size,
  perfTier,
  feed,
  now,
  silent,
  urgentCount,
}: BoardWidgetProps & { value: BoardConfig }) {
  const low = perfTier === 'low'
  const visible = usePageVisible()
  const compact = role === 'ticker' || role === 'footer' || size === 'sm'
  const pool =
    value.source === 'feed' && !silent
      ? [...feed]
          .sort((left, right) =>
            value.order === 'latest' ? right.createdAt - left.createdAt : 0,
          )
          .slice(0, role === 'ticker' ? 1 : Math.min(5, Math.max(1, value.maxItems)))
      : []
  const interval = resolveCarouselInterval(value.rotateSec, perfTier)
  const paused = low || !visible || pool.length <= 1
  const index = useCarousel(pool.length, interval, paused)

  if (value.source === 'static') {
    const text = value.text.trim()
    if (!text) return <Empty text={value.emptyText} />
    return (
      <BoardBody
        title={value.title}
        text={limitText(text, role)}
        meta=""
        compact={compact}
        silent={silent}
        hero={size === 'hero'}
      />
    )
  }

  if (silent) {
    if (urgentCount <= 0) return <Empty text={value.emptyText} />
    return (
      <BoardBody
        title={value.title}
        text={`${urgentCount} 条紧急留言`}
        meta=""
        compact={compact}
        silent
        hero={false}
      />
    )
  }

  if (pool.length === 0) return <Empty text={value.emptyText} />

  const item = pool[index] ?? pool[0]
  const meta = value.showMeta
    ? `${authorInitial(item.authorName)} · ${relativeTime(now, item.createdAt)}`
    : ''

  return (
    <BoardBody
      title={value.title}
      text={limitText(item.text, role)}
      meta={meta}
      compact={compact}
      silent={false}
      hero={size === 'hero'}
    />
  )
}

function limitText(text: string, role: LayoutRole): string {
  return text.slice(0, role === 'ticker' || role === 'footer' ? 24 : 60)
}

function BoardBody({
  title,
  text,
  meta,
  compact,
  silent,
  hero,
}: {
  title: string
  text: string
  meta: string
  compact: boolean
  silent: boolean
  hero: boolean
}) {
  const scale = hero ? 5.4 : compact ? 3.1 : 4.2

  return (
    <div className="flex h-full w-full min-w-0 flex-col justify-center gap-[0.8vh]">
      {title && !silent ? (
        <p
          className="truncate tracking-[0.16em] text-[var(--muted)]"
          style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {title}
        </p>
      ) : null}

      <p
        className="min-w-0 whitespace-pre-wrap font-medium leading-snug"
        style={{ ...LINE_CLAMP, fontSize: `calc(${scale} * var(--fsu) * var(--font-scale, 1))` }}
      >
        {text}
      </p>

      {meta ? (
        <p
          className="truncate text-[var(--muted)]"
          style={{ fontSize: 'calc(2.5 * var(--fsu))' }}
        >
          {meta}
        </p>
      ) : null}
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text || '还没有新消息'}
    </p>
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
