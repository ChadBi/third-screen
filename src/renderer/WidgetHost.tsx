import type { Space, Widget } from '../core/model'
import { ClockWidget } from '../widgets/ClockWidget'
import { CountdownWidget } from '../widgets/CountdownWidget'
import { ImageWidget } from '../widgets/ImageWidget'
import { ListWidget } from '../widgets/ListWidget'
import { MetricWidget } from '../widgets/MetricWidget'
import { NoteWidget } from '../widgets/NoteWidget'
import { PresenceWidget } from '../widgets/PresenceWidget'
import { VoteWidget } from '../widgets/VoteWidget'

interface WidgetHostProps {
  widget: Widget
  space: Space
}

/** 白名单分发：未知组件只渲染占位，不允许整屏崩溃。 */
export function WidgetHost({ widget, space }: WidgetHostProps) {
  switch (widget.type) {
    case 'clock':
      return <ClockWidget />
    case 'countdown':
      return <CountdownWidget slot={widget.slot} props={widget.props} />
    case 'presence':
      return <PresenceWidget space={space} props={widget.props} />
    case 'note':
      return <NoteWidget slot={widget.slot} props={widget.props} />
    case 'list':
      return <ListWidget slot={widget.slot} props={widget.props} />
    case 'image':
      return <ImageWidget props={widget.props} />
    case 'metric':
      return <MetricWidget slot={widget.slot} props={widget.props} />
    case 'vote':
      return <VoteWidget widget={widget} />
    default:
      return (
        <div
          className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[var(--muted)] px-[3vw] text-center text-[var(--muted)] opacity-60"
          style={{ fontSize: 'calc(2.4 * var(--fsu) * var(--font-scale, 1))' }}
        >
          暂不支持该组件
        </div>
      )
  }
}
