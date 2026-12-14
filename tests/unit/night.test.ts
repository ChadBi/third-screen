import { describe, expect, it } from 'vitest'
import {
  clampDim,
  DEFAULT_NIGHT_SETTINGS,
  describeNightWindow,
  isNightWindow,
  NIGHT_DIM_MAX,
  NIGHT_SHIFT_STEPS,
  NIGHT_WAKE_MS,
  nightClockLabel,
  nightDimOpacity,
  nightPhase,
  nightShift,
  normalizeNightSettings,
  parseClockMinutes,
} from '../../src/core/night'
import type { NightSettings } from '../../src/core/night'

/** 固定本地时间，避免用例跟着运行机器的时区跳。 */
function localAt(hour: number, minute = 0, second = 0): number {
  return new Date(2026, 11, 15, hour, minute, second, 0).getTime()
}

const night: NightSettings = { ...DEFAULT_NIGHT_SETTINGS }

describe('夜间时段判定', () => {
  it('解析 HH:mm，非法值返回 null', () => {
    expect(parseClockMinutes('22:00')).toBe(22 * 60)
    expect(parseClockMinutes('07:05')).toBe(7 * 60 + 5)
    expect(parseClockMinutes('7:00')).toBeNull()
    expect(parseClockMinutes('24:00')).toBeNull()
    expect(parseClockMinutes('')).toBeNull()
  })

  it('跨零点时段包含两端起点，不包含终点', () => {
    const inWindow = (hour: number, minute = 0) =>
      isNightWindow(localAt(hour, minute), '22:00', '07:00')

    expect(inWindow(21, 59)).toBe(false)
    expect(inWindow(22, 0)).toBe(true)
    expect(inWindow(23, 59)).toBe(true)
    expect(inWindow(0, 0)).toBe(true)
    expect(inWindow(6, 59)).toBe(true)
    expect(inWindow(7, 0)).toBe(false)
    expect(inWindow(12, 0)).toBe(false)
  })

  it('不跨零点的时段只覆盖区间内', () => {
    const inWindow = (hour: number) => isNightWindow(localAt(hour), '09:00', '17:00')
    expect(inWindow(8)).toBe(false)
    expect(inWindow(9)).toBe(true)
    expect(inWindow(16)).toBe(true)
    expect(inWindow(17)).toBe(false)
  })

  it('起终点相同或非法时视为没有时段，宁可不压暗', () => {
    expect(isNightWindow(localAt(23), '22:00', '22:00')).toBe(false)
    expect(isNightWindow(localAt(23), 'abc', '07:00')).toBe(false)
  })
})

describe('夜间压暗状态机', () => {
  const settings: NightSettings = { ...DEFAULT_NIGHT_SETTINGS }

  it('关闭或不在时段时为 off', () => {
    expect(nightPhase({ ...settings, enabled: false }, localAt(23), 0)).toBe('off')
    expect(nightPhase(settings, localAt(12), 0)).toBe('off')
  })

  it('进入时段即压暗', () => {
    expect(nightPhase(settings, localAt(22, 0), 0)).toBe('dimmed')
  })

  it('唤醒 30 秒内保持正常亮度，到点重新压暗', () => {
    const awakeAt = localAt(23, 0, 0)
    const wakeUntil = awakeAt + NIGHT_WAKE_MS

    expect(nightPhase(settings, awakeAt, wakeUntil)).toBe('awake')
    expect(nightPhase(settings, awakeAt + NIGHT_WAKE_MS - 1_000, wakeUntil)).toBe('awake')
    expect(nightPhase(settings, awakeAt + NIGHT_WAKE_MS, wakeUntil)).toBe('dimmed')
    expect(nightPhase(settings, awakeAt + NIGHT_WAKE_MS + 60_000, wakeUntil)).toBe('dimmed')
  })

  it('时段结束后回到 off，即使还在唤醒窗口内', () => {
    const wakeUntil = localAt(7, 0) + 10_000
    expect(nightPhase(settings, localAt(6, 59), wakeUntil)).toBe('awake')
    expect(nightPhase(settings, localAt(7, 0), wakeUntil)).toBe('off')
  })

  it('遮罩只在压暗态叠加，暗度按百分比换算', () => {
    expect(nightDimOpacity({ ...settings, dim: 60 }, 'dimmed')).toBeCloseTo(0.6)
    expect(nightDimOpacity({ ...settings, dim: 0 }, 'dimmed')).toBe(0)
    expect(nightDimOpacity({ ...settings, dim: 90 }, 'dimmed')).toBeCloseTo(0.9)
    expect(nightDimOpacity(settings, 'awake')).toBe(0)
    expect(nightDimOpacity(settings, 'off')).toBe(0)
  })

  it('暗度上限 90%，非法值回退默认', () => {
    expect(clampDim(120)).toBe(NIGHT_DIM_MAX)
    expect(clampDim(-10)).toBe(0)
    expect(clampDim(33.4)).toBe(33)
    expect(clampDim(Number.NaN)).toBe(DEFAULT_NIGHT_SETTINGS.dim)
  })
})

describe('防烧屏位移', () => {
  const shifted: NightSettings = { ...DEFAULT_NIGHT_SETTINGS, pixelShift: true }
  const now = localAt(23)

  it('默认关闭（D064）', () => {
    expect(nightShift(DEFAULT_NIGHT_SETTINGS, 'dimmed', 'high', now)).toBeNull()
  })

  it('开启后压暗期间只在整数像素令牌里轮换', () => {
    const offsets = Array.from({ length: NIGHT_SHIFT_STEPS.length }, (_, index) => {
      const step = NIGHT_SHIFT_STEPS[index]
      return { x: step[0], y: step[1] }
    })

    for (let minute = 0; minute < 24 * 60; minute += 5) {
      const offset = nightShift(shifted, 'dimmed', 'high', localAt(0) + minute * 60_000)
      expect(offset).not.toBeNull()
      expect(offsets).toContainEqual(offset)
    }
  })

  it('低端档不启用，唤醒时也不位移', () => {
    expect(nightShift(shifted, 'dimmed', 'low', now)).toBeNull()
    expect(nightShift(shifted, 'awake', 'mid', now)).toBeNull()
    expect(nightShift(shifted, 'off', 'high', now)).toBeNull()
  })
})

describe('夜间设置读写', () => {
  it('缺字段与脏数据逐项兜底', () => {
    expect(normalizeNightSettings(null)).toEqual(DEFAULT_NIGHT_SETTINGS)
    expect(
      normalizeNightSettings({ enabled: 'yes', start: '25:00', end: '07:00', dim: 300, mode: 'x' }),
    ).toEqual({
      ...DEFAULT_NIGHT_SETTINGS,
      start: DEFAULT_NIGHT_SETTINGS.start,
      dim: NIGHT_DIM_MAX,
    })
  })

  it('跨零点在设置里写明「次日」', () => {
    expect(describeNightWindow(night)).toBe('22:00–次日 07:00')
    expect(describeNightWindow({ ...night, start: '09:00', end: '17:00' })).toBe('09:00–17:00')
    expect(describeNightWindow({ ...night, start: '22:00', end: '22:00' })).toBe(
      '起止相同，暂不生效',
    )
  })

  it('极简时钟只给时分', () => {
    expect(nightClockLabel(localAt(7, 5))).toBe('07:05')
    expect(nightClockLabel(localAt(23, 45))).toBe('23:45')
  })
})
