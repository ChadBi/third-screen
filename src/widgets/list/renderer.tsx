import { ListWidget } from '../ListWidget'
import { slotOf } from '../legacy-slot'
import type { BlockProps } from '../../renderer/types'

export default function ListRenderer({ props, role }: BlockProps) {
  return <ListWidget slot={slotOf(role)} props={props} />
}
