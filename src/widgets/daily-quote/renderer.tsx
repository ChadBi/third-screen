import { useRuntimeNow, useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { DailyQuoteWidget } from '../DailyQuoteWidget'

export default function DailyQuoteRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const now = useRuntimeNow()

  return (
    <DailyQuoteWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      now={now}
    />
  )
}
