import { describe, expect, it } from 'vitest'
import { describeNetworkType, describeOrientation, resolveLowPower } from '../../src/core/device'

describe('resolveLowPower', () => {
  it('现代设备保持完整模式', () => {
    const decision = resolveLowPower({
      deviceMemoryGb: 8,
      hardwareConcurrency: 8,
      saveData: false,
      effectiveType: '4g',
      batteryLevel: 0.8,
      batteryCharging: false,
    })

    expect(decision.lowPower).toBe(false)
    expect(decision.reasons).toEqual([])
  })

  it('内存和 CPU 偏低时进入低配', () => {
    const decision = resolveLowPower({ deviceMemoryGb: 2, hardwareConcurrency: 4 })

    expect(decision.lowPower).toBe(true)
    expect(decision.reasons).toContain('内存 ≤ 2GB')
    expect(decision.reasons).toContain('CPU ≤ 4 核')
  })

  it('省流量与慢网络都会触发低配', () => {
    expect(resolveLowPower({ saveData: true }).lowPower).toBe(true)
    expect(resolveLowPower({ effectiveType: '3g' }).lowPower).toBe(true)
    expect(resolveLowPower({ effectiveType: '4g' }).lowPower).toBe(false)
  })

  it('低电量且未充电时进入低配，充电中则不算', () => {
    expect(resolveLowPower({ batteryLevel: 0.15, batteryCharging: false }).lowPower).toBe(true)
    expect(resolveLowPower({ batteryLevel: 0.15, batteryCharging: true }).lowPower).toBe(false)
  })

  it('缺少信息时不误判', () => {
    expect(resolveLowPower({})).toEqual({ lowPower: false, reasons: [] })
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
