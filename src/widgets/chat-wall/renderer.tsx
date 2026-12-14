import { useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { ChatWallWidget } from '../ChatWallWidget'

export default function ChatWallRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()

  return (
    <ChatWallWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      feed={runtime.feed}
      now={runtime.now}
      silent={runtime.silent}
    />
  )
}
