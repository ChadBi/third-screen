import { useWidgetRuntime, useRuntimeNow } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { TodoWidget } from '../TodoWidget'

export default function TodoRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const now = useRuntimeNow()

  return (
    <TodoWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      canWrite={runtime.canWrite}
      now={now}
    />
  )
}
