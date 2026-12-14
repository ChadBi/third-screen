import { describe, expect, it } from 'vitest'
import {
  describeNetworkType,
  describeOrientation,
  describePerfTier,
  resolveLowPower,
  resolvePerfTier,
} from '../../src/core/device'

describe('resolvePerfTier', () => {
  it('现代设备保持高端', () => {
    const decision = resolvePerfTier({
      deviceMemoryGb: 8,
      hardwareConcurrency: 8,
      saveData: false,
      effectiveType: '4g',
      batteryLevel: 0.8,
      batteryCharging: false,
    })

    expect(decision.tier).toBe('high')
    expect(decision.reasons).toEqual([])
  })

  it('内存 ≤ 2GB 或 CPU ≤ 4 核进入低端', () => {
    const decision = resolvePerfTier({ deviceMemoryGb: 2, hardwareConcurrency: 4 })

    expect(decision.tier).toBe('low')
    expect(decision.reasons).toContain('内存 ≤ 2GB')
    expect(decision.reasons).toContain('CPU ≤ 4 核')
  })

  it('内存 3–4GB 或 CPU 5–6 核进入中端', () => {
    expect(resolvePerfTier({ deviceMemoryGb: 4 }).tier).toBe('mid')
    expect(resolvePerfTier({ hardwareConcurrency: 6 }).tier).toBe('mid')
    expect(resolvePerfTier({ deviceMemoryGb: 4, hardwareConcurrency: 6 }).reasons).toEqual([
      '内存 ≤ 4GB',
      'CPU ≤ 6 核',
    ])
  })

  it('低端条件优先于中端', () => {
    const decision = resolvePerfTier({ deviceMemoryGb: 2, hardwareConcurrency: 6 })
    expect(decision.tier).toBe('low')
    expect(decision.reasons).toEqual(['内存 ≤ 2GB'])
  })

  it('省流量与 2G 进入低端，3G 只降到中端', () => {
    expect(resolvePerfTier({ saveData: true }).tier).toBe('low')
    expect(resolvePerfTier({ effectiveType: '2g' }).tier).toBe('low')
    expect(resolvePerfTier({ effectiveType: '3g' }).tier).toBe('mid')
    expect(resolvePerfTier({ effectiveType: '4g' }).tier).toBe('high')
  })

  it('低电量且未充电进入低端，充电中则不算', () => {
    expect(resolvePerfTier({ batteryLevel: 0.15, batteryCharging: false }).tier).toBe('low')
    expect(resolvePerfTier({ batteryLevel: 0.15, batteryCharging: true }).tier).toBe('high')
  })

  it('缺少信息时不误判', () => {
    expect(resolvePerfTier({})).toEqual({ tier: 'high', reasons: [] })
  })
})

describe('resolveLowPower（旧接口）', () => {
  it('只在低端时为 true，中端不算低配', () => {
    expect(resolveLowPower({ deviceMemoryGb: 2 }).lowPower).toBe(true)
    expect(resolveLowPower({ deviceMemoryGb: 4 }).lowPower).toBe(false)
    expect(resolveLowPower({})).toEqual({ lowPower: false, reasons: [] })
  })
})

describe('describePerfTier', () => {
  it('三档有中文标签', () => {
    expect(describePerfTier('low')).toBe('低端')
    expect(describePerfTier('mid')).toBe('中端')
    expect(describePerfTier('high')).toBe('高端')
  })
})

describe('describeNetworkType', () => {
  it('把网络类型翻译成中文档位', () => {
    expect(describeNetworkType(undefined)).toBe('未知')
    expect(describeNetworkType('2g')).toBe('很慢')
    expect(describeNetworkType('3g')).toBe('一般')
    expect(describeNetworkType('4g')).toBe('良好')
  })
})

describe('describeOrientation', () => {
  it('按宽高判断横竖屏', () => {
    expect(describeOrientation(720, 1280)).toBe('portrait')
    expect(describeOrientation(1280, 720)).toBe('landscape')
    expect(describeOrientation(800, 800)).toBe('portrait')
  })
})
