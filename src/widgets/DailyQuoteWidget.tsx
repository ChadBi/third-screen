import { localDateKey } from '../core/dates'
import { quoteDateLabel, quoteView, resolveQuote } from '../core/quote'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { dailyQuoteManifest } from './daily-quote/manifest'
import type { DailyQuoteProps } from './daily-quote/manifest'

interface DailyQuoteWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  now: number
}

export function DailyQuoteWidget(input: DailyQuoteWidgetProps) {
  const parsed = dailyQuoteManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="每日一句配置无效" />
  return <DailyQuoteContent {...input} value={parsed.data} />
}

function DailyQuoteContent({
  value,
  size,
  role,
  perfTier,
  now,
}: DailyQuoteWidgetProps & { value: DailyQuoteProps }) {
  const dateKey = localDateKey(now)
  const resolved = resolveQuote(value, dateKey)
  const view = quoteView(value, perfTier)
  const text = resolved.quote.text.trim()

  if (!text) {
    return (
      <p
        className="text-[var(--muted)]"
        style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {value.emptyText}
      </p>
    )
  }

  const compact = size === 'sm' || role === 'ticker' || role === 'footer'
  const scale = role === 'main' ? (size === 'hero' ? 5.2 : 4.2) : compact ? 2.4 : 3

  return (
    <div className="flex h-full w-full min-w-0 flex-col justify-center gap-[0.8vh]">
      <p
        className="min-w-0 text-balance"
        style={{
          fontSize: `calc(${scale} * var(--fsu) * var(--font-scale, 1))`,
          lineHeight: 1.45,
          overflowWrap: 'anywhere',
        }}
      >
        {text}
      </p>

      {view.showAuthor && resolved.quote.author ? (
        <p
          className="truncate text-[var(--muted)]"
          style={{ fontSize: 'calc(2 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {resolved.quote.author}
        </p>
      ) : null}

      {view.showDate ? (
        <p
          className="truncate text-[var(--muted)]"
          style={{ fontSize: 'calc(1.9 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {quoteDateLabel(dateKey)}
        </p>
      ) : null}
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
