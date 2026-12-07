import type { Space, Widget } from '../core/model'
import { ClockWidget } from '../widgets/ClockWidget'
import { NoteWidget } from '../widgets/NoteWidget'
import { PresenceWidget } from '../widgets/PresenceWidget'

interface WidgetHostProps {
  widget: Widget
  space: Space
}

/** 白名单分发：未知组件只渲染占位，不允许整屏崩溃。 */
export function WidgetHost({ widget, space }: WidgetHostProps) {
  switch (widget.type) {
    case 'clock':
      return <ClockWidget />
    case 'presence':
      return <PresenceWidget space={space} />
    case 'note':
      return <NoteWidget slot={widget.slot} props={widget.props} />
    default:
      return (
        <div
          className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[var(--muted)] px-[3vw] text-center text-[var(--muted)] opacity-60"
          style={{ fontSize: 'calc(2.4vw * var(--font-scale, 1))' }}
        >
          {widget.type} 组件将在 v0.5 上线
        </div>
      )
  }
}
