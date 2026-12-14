import { useRuntimeNow, useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { AgendaWidget } from '../AgendaWidget'

export default function AgendaRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const now = useRuntimeNow()

  return (
    <AgendaWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      now={now}
      canPage={runtime.mode === 'control'}
    />
  )
}
