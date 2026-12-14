import { MetricWidget } from '../MetricWidget'
import { slotOf } from '../legacy-slot'
import type { BlockProps } from '../../renderer/types'

export default function MetricRenderer({ props, role }: BlockProps) {
  return <MetricWidget slot={slotOf(role)} props={props} />
}
