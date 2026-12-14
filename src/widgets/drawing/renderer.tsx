import { useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { DrawingWidget } from '../DrawingWidget'

export default function DrawingRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()

  return (
    <DrawingWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      mode={runtime.mode}
      canWrite={runtime.canWrite}
      silent={runtime.silent}
      screenId={runtime.screenId}
    />
  )
}
