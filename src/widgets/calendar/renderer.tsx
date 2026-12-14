import { useWidgetRuntime, useRuntimeNow } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { CalendarWidget } from '../CalendarWidget'

export default function CalendarRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const now = useRuntimeNow()

  return (
    <CalendarWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      canPage={runtime.mode === 'control'}
      now={now}
    />
  )
}
