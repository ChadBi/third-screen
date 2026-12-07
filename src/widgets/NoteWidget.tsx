import type { Slot, WidgetPropValue } from '../core/model'

/** 以 --fsu 为基准的字号倍数；竖屏与横屏共用同一套节奏。 */
const slotScale: Record<Slot, number> = {
  header: 3,
  main: 6,
  ticker: 3.2,
  footer: 2.6,
}

interface NoteWidgetProps {
  slot: Slot
  props: Record<string, WidgetPropValue>
}

export function NoteWidget({ slot, props }: NoteWidgetProps) {
  const text = typeof props.text === 'string' && props.text.trim() ? props.text : '说一句话，生成今天的屏'

  return (
    <p
      className={slot === 'main' ? 'font-medium leading-tight' : 'leading-snug text-[var(--muted)]'}
      style={{ fontSize: `calc(${slotScale[slot]} * var(--fsu) * var(--font-scale, 1))` }}
    >
      {text}
    </p>
  )
}
