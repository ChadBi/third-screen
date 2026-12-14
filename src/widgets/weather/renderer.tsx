import { useRuntimeNow, useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { WeatherWidget } from '../WeatherWidget'

export default function WeatherRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  const now = useRuntimeNow()

  return (
    <WeatherWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      now={now}
    />
  )
}
