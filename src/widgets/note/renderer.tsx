import { NoteWidget } from '../NoteWidget'
import { slotOf } from '../legacy-slot'
import type { BlockProps } from '../../renderer/types'

export default function NoteRenderer({ props, role }: BlockProps) {
  return <NoteWidget slot={slotOf(role)} props={props} />
}
