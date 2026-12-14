import { VoteWidget } from '../VoteWidget'
import { slotOf } from '../legacy-slot'
import type { Widget } from '../../core/model'
import type { BlockProps } from '../../renderer/types'

export default function VoteRenderer({ blockId, props, role }: BlockProps) {
  const widget: Widget = {
    id: blockId,
    type: 'vote',
    slot: slotOf(role),
    props,
    visibility: 'space',
  }

  return <VoteWidget widget={widget} />
}
