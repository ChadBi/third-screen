import { SLOTS } from '../core/model'
import type { ScreenSpec, Slot, Space } from '../core/model'
import { WidgetHost } from './WidgetHost'

const slotAlignment: Record<Slot, string> = {
  header: 'justify-start items-start',
  main: 'justify-center items-stretch',
  ticker: 'justify-center items-center',
  footer: 'justify-end items-end',
}

interface SlotLayoutProps {
  spec: ScreenSpec
  space: Space
}

export function SlotLayout({ spec, space }: SlotLayoutProps) {
  const hasPresentMember = space.members.some((member) => member.presence === 'here')

  return (
    <div
      className="grid h-full w-full gap-[2.5vw] p-[4vw]"
      style={{ gridTemplateRows: '12% 56% 14% 18%' }}
    >
      {SLOTS.map((slot) => {
        const widgets = spec.slots[slot].filter((widget) => {
          if (widget.visibility === 'private') return false
          if (widget.visibility === 'present' && !hasPresentMember) return false
          return true
        })

        return (
          <section
            key={slot}
            data-slot={slot}
            className={`flex min-h-0 flex-col gap-[1.5vw] overflow-hidden ${slotAlignment[slot]}`}
          >
            {widgets.map((widget) => (
              <WidgetHost key={widget.id} widget={widget} space={space} />
            ))}
          </section>
        )
      })}
    </div>
  )
}
