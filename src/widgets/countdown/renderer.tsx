import { CountdownWidget } from '../CountdownWidget'
import { slotOf } from '../legacy-slot'
import type { BlockProps } from '../../renderer/types'

export default function CountdownRenderer({ props, role }: BlockProps) {
  return <CountdownWidget slot={slotOf(role)} props={props} />
}
