import { describe, expect, it } from 'vitest'
import {
  formatClockDate,
  formatClockTime,
  msUntilNextMinute,
  resolveClockFormat,
  safeTimeZone,
  weekdayLabel,
  zonedParts,
} from '../../src/core/clock'
import { clockManifest } from '../../src/widgets/clock/manifest'

describe('clock 配置校验', () => {
  it('strict props：未知字段被拒绝', () => {
    const result = clockManifest.props.safeParse({ className: 'evil' })
    expect(result.success).toBe(false)
  })

  it('默认值补齐 auto 与不带日期', () => {
    const result = clockManifest.props.safeParse({})
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data.format).toBe('auto')
    expect(result.data.showDate).toBe(false)
    expect(result.data.emphasize).toBe('time')
  })

  it('label 超过 12 字被拒绝', () => {
    expect(clockManifest.props.safeParse({ label: '很'.repeat(13) }).success).toBe(false)
    expect(clockManifest.props.safeParse({ label: '很'.repeat(12) }).success).toBe(true)
  })
})

describe('clock 时间与日期', () => {
  it('分钟边界刷新：下一次分钟边界的延迟在 1–60 秒之间', () => {
    expect(msUntilNextMinute(0)).toBe(60_000)
    expect(msUntilNextMinute(1_000)).toBe(59_000)
    expect(msUntilNextMinute(59_999)).toBe(1)
  })

  it('低配强制 HH:mm，高配才允许秒', () => {
    expect(resolveClockFormat('HH:mm:ss', false)).toBe('HH:mm:ss')
    expect(resolveClockFormat('HH:mm:ss', true)).toBe('HH:mm')
    expect(resolveClockFormat('auto', false)).toBe('HH:mm')
  })

  it('CLK-01：设备 UTC，时区 Asia/Shanghai 显示东八区', () => {
    const parts = zonedParts(Date.UTC(2026, 0, 1, 0, 0), 'Asia/Shanghai')
    expect([parts.year, parts.month, parts.day, parts.hour]).toEqual([2026, 1, 1, 8])
  })

  it('CLK-02：非法时区静默回退设备时区', () => {
    expect(safeTimeZone('Mars/Base')).toBeUndefined()
    expect(safeTimeZone('Asia/Shanghai')).toBe('Asia/Shanghai')
  })

  it('CLK-05：跨年时日期与星期同帧更新', () => {
    const before = zonedParts(Date.UTC(2026, 11, 31, 23, 59), 'UTC')
    const after = zonedParts(Date.UTC(2027, 0, 1, 0, 0), 'UTC')

    expect(formatClockDate(before, 'YYYY-MM-DD', true)).toBe('2026-12-31')
    expect(formatClockDate(after, 'YYYY-MM-DD', true)).toBe('2027-01-01')
    expect(weekdayLabel(before.weekday, false)).toBe('周四')
    expect(weekdayLabel(after.weekday, false)).toBe('周五')
  })

  it('hour12 的 AM/PM 与 12 点边界正确', () => {
    const midnight = zonedParts(Date.UTC(2026, 0, 1, 0, 5), 'UTC')
    const afternoon = zonedParts(Date.UTC(2026, 0, 1, 13, 5), 'UTC')

    expect(formatClockTime(midnight, 'HH:mm', true)).toEqual({ time: '12:05', period: 'AM' })
    expect(formatClockTime(afternoon, 'HH:mm', true)).toEqual({ time: '01:05', period: 'PM' })
    expect(formatClockTime(afternoon, 'HH:mm', false).time).toBe('13:05')
  })

  it('日期格式 auto 在 compact 下用 MM-DD', () => {
    const parts = zonedParts(Date.UTC(2026, 11, 5, 8, 0), 'UTC')
    expect(formatClockDate(parts, 'auto', true)).toBe('12-05')
    expect(formatClockDate(parts, 'auto', false)).toBe('12月5日')
    expect(formatClockDate(parts, 'none', false)).toBe('')
  })
})
