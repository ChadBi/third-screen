import { useWidgetRuntime, useRuntimeNow } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { PhotoWallWidget } from '../PhotoWallWidget'

export default function PhotoWallRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const now = useRuntimeNow()

  return (
    <PhotoWallWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      mode={runtime.mode}
      now={now}
    />
  )
}
