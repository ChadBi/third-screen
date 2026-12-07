import type { Slot, WidgetPropValue } from '../core/model'

interface ListWidgetProps {
  slot: Slot
  props: Record<string, WidgetPropValue>
}

const MAX_ITEMS = 6

function readItems(props: Record<string, WidgetPropValue>): string[] {
  const raw = props.items
  if (typeof raw !== 'string') return []
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_ITEMS)
}

export function ListWidget({ slot, props }: ListWidgetProps) {
  const title = typeof props.title === 'string' ? props.title : ''
  const items = readItems(props)
  const compact = slot !== 'main'

  if (items.length === 0) {
    return (
      <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}>
        还没有条目
      </p>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-center">
      {title ? (
        <p
          className="text-[var(--muted)]"
          style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {title}
        </p>
      ) : null}

      <ul className={title ? 'mt-[1.4vw] space-y-[1.1vw]' : 'space-y-[1.1vw]'}>
        {items.map((item, index) => (
          <li
            key={`${index}-${item}`}
            className="flex items-start gap-[1.4vw]"
            style={{ fontSize: `calc(${compact ? 2.8 : 3.8} * var(--fsu) * var(--font-scale, 1))` }}
          >
            <span
              aria-hidden="true"
              className="mt-[0.7em] inline-block h-[2px] w-[1.6vw] min-w-3 shrink-0 bg-[var(--accent)]"
            />
            <span className="leading-snug">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
