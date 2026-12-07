import type { Slot, WidgetPropValue } from '../core/model'

const slotFontSize: Record<Slot, string> = {
  header: 'calc(3vw * var(--font-scale, 1))',
  main: 'calc(6vw * var(--font-scale, 1))',
  ticker: 'calc(3.2vw * var(--font-scale, 1))',
  footer: 'calc(2.6vw * var(--font-scale, 1))',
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
      style={{ fontSize: slotFontSize[slot] }}
    >
      {text}
    </p>
  )
}
