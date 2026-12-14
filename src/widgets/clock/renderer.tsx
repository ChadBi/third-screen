import { useClockNow } from '../../renderer/clock-source'
import { useWidgetRuntime, useRuntimeNow } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { ClockWidget } from '../ClockWidget'

export default function ClockRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const wantsSeconds = props.format === 'HH:mm:ss' && runtime.perfTier === 'high'
  const secondsNow = useClockNow(wantsSeconds)
  const minuteNow = useRuntimeNow()
  const now = wantsSeconds ? secondsNow : minuteNow

  return (
    <ClockWidget
      props={props}
      size={size}
      role={role}
      now={now}
      perfTier={runtime.perfTier}
      silent={runtime.silent}
    />
  )
}
