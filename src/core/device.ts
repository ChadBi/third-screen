/**
 * 设备能力判定（纯函数）。
 * 探测在 `platform/capabilities.ts`，这里只负责"属于哪一档"与文案，
 * 方便单测覆盖低端 / 中端 / 高端阈值。
 */

import type { PerfTier } from './spec/types'

export interface DeviceInput {
  deviceMemoryGb?: number
  hardwareConcurrency?: number
  saveData?: boolean
  effectiveType?: string
  batteryLevel?: number
  batteryCharging?: boolean
}

export interface PerfDecision {
  tier: PerfTier
  reasons: string[]
}

export interface LowPowerDecision {
  lowPower: boolean
  reasons: string[]
}

/** 2G 及以下按低端处理；3G 只降到中端，避免把"网慢"直接当成"机器旧"。 */
const LOW_NETWORKS = new Set(['slow-2g', '2g'])
const MID_NETWORKS = new Set(['3g'])

/**
 * 三档判定：低端优先，其次中端，都不命中才是高端。
 * 条件只解释原因，不叠加权重；缺信息时按高端处理，避免误伤新设备。
 */
export function resolvePerfTier(input: DeviceInput): PerfDecision {
  const low: string[] = []
  const mid: string[] = []

  if (input.deviceMemoryGb !== undefined) {
    if (input.deviceMemoryGb <= 2) low.push('内存 ≤ 2GB')
    else if (input.deviceMemoryGb <= 4) mid.push('内存 ≤ 4GB')
  }

  if (input.hardwareConcurrency !== undefined) {
    if (input.hardwareConcurrency <= 4) low.push('CPU ≤ 4 核')
    else if (input.hardwareConcurrency <= 6) mid.push('CPU ≤ 6 核')
  }

  if (input.saveData) low.push('开启了省流量')

  if (input.effectiveType) {
    if (LOW_NETWORKS.has(input.effectiveType)) {
      low.push(`网络较慢（${input.effectiveType}）`)
    } else if (MID_NETWORKS.has(input.effectiveType)) {
      mid.push('网络一般（3g）')
    }
  }

  if (
    input.batteryLevel !== undefined &&
    input.batteryCharging !== true &&
    input.batteryLevel <= 0.2
  ) {
    low.push('电量 ≤ 20%')
  }

  if (low.length > 0) return { tier: 'low', reasons: low }
  if (mid.length > 0) return { tier: 'mid', reasons: mid }
  return { tier: 'high', reasons: [] }
}

/** 旧接口：只关心"是否低配"的调用方继续用它，语义等价于 tier === 'low'。 */
export function resolveLowPower(input: DeviceInput): LowPowerDecision {
  const decision = resolvePerfTier(input)
  return { lowPower: decision.tier === 'low', reasons: decision.reasons }
}

export function describePerfTier(tier: PerfTier): string {
  if (tier === 'low') return '低端'
  if (tier === 'mid') return '中端'
  return '高端'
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
