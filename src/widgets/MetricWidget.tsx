import type { Slot, WidgetPropValue } from '../core/model'

interface MetricWidgetProps {
  slot: Slot
  props: Record<string, WidgetPropValue>
}

export function MetricWidget({ slot, props }: MetricWidgetProps) {
  const label = typeof props.label === 'string' ? props.label : '指标'
  const unit = typeof props.unit === 'string' ? props.unit : ''
  const raw = props.value
  const value = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw : '—'
  const compact = slot !== 'main'

  return (
    <div className="flex h-full flex-col justify-center">
      <p
        className="text-[var(--muted)]"
        style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {label}
      </p>

      <div className="mt-[1vw] flex items-baseline gap-[1vw]">
        <span
          className="font-light tracking-[-0.03em]"
          style={{
            fontSize: `calc(${compact ? 6 : 10} * var(--fsu) * var(--font-scale, 1))`,
            lineHeight: 1,
          }}
        >
          {value}
        </span>
        {unit ? (
          <span
            className="text-[var(--muted)]"
            style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
          >
            {unit}
          </span>
        ) : null}
      </div>
    </div>
  )
}
