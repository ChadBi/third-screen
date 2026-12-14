import { useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { TimerWidget } from '../TimerWidget'

export default function TimerRenderer({ blockId, props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()

  return (
    <TimerWidget
      blockId={blockId}
      screenId={runtime.screenId}
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      interactive={runtime.mode === 'display'}
    />
  )
}
