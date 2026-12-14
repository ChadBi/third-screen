import { useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { VoiceNoteWidget } from '../VoiceNoteWidget'

export default function VoiceNoteRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()

  return (
    <VoiceNoteWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      mode={runtime.mode}
      silent={runtime.silent}
    />
  )
}
