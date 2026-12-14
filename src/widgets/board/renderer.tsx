import { useWidgetRuntime, useRuntimeNow } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { BoardWidget } from '../BoardWidget'

export default function BoardRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const now = useRuntimeNow()

  return (
    <BoardWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      feed={runtime.feed}
      now={now}
      silent={runtime.silent}
      urgentCount={runtime.urgentCount}
    />
  )
}
