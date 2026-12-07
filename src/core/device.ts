/**
 * 设备能力判定（纯函数）。
 * 探测在 `platform/capabilities.ts`，这里只负责"什么算低配"与文案，
 * 方便单测覆盖旧设备阈值。
 */

export interface DeviceInput {
  deviceMemoryGb?: number
  hardwareConcurrency?: number
  saveData?: boolean
  effectiveType?: string
  batteryLevel?: number
  batteryCharging?: boolean
}

export interface LowPowerDecision {
  lowPower: boolean
  reasons: string[]
}

const SLOW_NETWORKS = new Set(['slow-2g', '2g', '3g'])

/** 任一条件命中即进入低配模式；条件只解释原因，不叠加权重。 */
export function resolveLowPower(input: DeviceInput): LowPowerDecision {
  const reasons: string[] = []

  if (input.deviceMemoryGb !== undefined && input.deviceMemoryGb <= 2) {
    reasons.push('内存 ≤ 2GB')
  }
  if (input.hardwareConcurrency !== undefined && input.hardwareConcurrency <= 4) {
    reasons.push('CPU ≤ 4 核')
  }
  if (input.saveData) reasons.push('开启了省流量')
  if (input.effectiveType && SLOW_NETWORKS.has(input.effectiveType)) {
    reasons.push(`网络较慢（${input.effectiveType}）`)
  }
  if (
    input.batteryLevel !== undefined &&
    input.batteryCharging !== true &&
    input.batteryLevel <= 0.2
  ) {
    reasons.push('电量 ≤ 20%')
  }

  return { lowPower: reasons.length > 0, reasons }
}

export function describeNetworkType(effectiveType?: string): string {
  if (!effectiveType) return '未知'
  if (effectiveType === 'slow-2g' || effectiveType === '2g') return '很慢'
  if (effectiveType === '3g') return '一般'
  if (effectiveType === '4g') return '良好'
  return effectiveType
}

export function describeOrientation(width: number, height: number): 'portrait' | 'landscape' {
  return height >= width ? 'portrait' : 'landscape'
}
