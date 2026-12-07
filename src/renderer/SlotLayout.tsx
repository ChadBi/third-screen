import { SLOTS } from '../core/model'
import type { ScreenSpec, Slot, Space } from '../core/model'
import { ErrorBoundary } from '../app/ErrorBoundary'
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
      className="grid h-full w-full"
      style={{
        gridTemplateRows: '12fr 56fr 14fr 18fr',
        gap: 'calc(2.5 * var(--fsu))',
        // 兼容刘海屏：在 3–4 个单位留白与安全区之间取较大值。
        padding:
          'max(calc(4 * var(--fsu)), env(safe-area-inset-top)) max(calc(4 * var(--fsu)), env(safe-area-inset-right)) max(calc(4 * var(--fsu)), env(safe-area-inset-bottom)) max(calc(4 * var(--fsu)), env(safe-area-inset-left))',
      }}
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
            className={`flex min-h-0 flex-col overflow-hidden ${slotAlignment[slot]}`}
            style={{ gap: 'calc(1.5 * var(--fsu))' }}
          >
            <ErrorBoundary
              scope={`slot:${slot}`}
              fallback={() => (
                <div
                  className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[var(--muted)] text-center text-[var(--muted)] opacity-60"
                  style={{ fontSize: 'calc(2.4 * var(--fsu) * var(--font-scale, 1))' }}
                >
                  该区域暂时不可用
                </div>
              )}
            >
              {widgets.map((widget) => (
                <WidgetHost key={widget.id} widget={widget} space={space} />
              ))}
            </ErrorBoundary>
          </section>
        )
      })}
    </div>
  )
}
