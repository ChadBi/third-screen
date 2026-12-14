import { useClockNow } from '../../renderer/clock-source'
import { useWidgetRuntime, useRuntimeNow } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { ClockWidget } from '../ClockWidget'

export default function ClockRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()
  // 秒级刷新只在低端关闭；中端仍尊重组件的 HH:mm:ss 配置（M4 未收紧时钟刷新）。
  const wantsSeconds = props.format === 'HH:mm:ss' && runtime.perfTier !== 'low'
  const secondsNow = useClockNow(wantsSeconds)
  const minuteNow = useRuntimeNow()
  const now = wantsSeconds ? secondsNow : minuteNow

  return (
    <ClockWidget
      props={props}
      size={size}
      role={role}
      now={now}
      perfTier={runtime.perfTier}
      silent={runtime.silent}
    />
  )
}
