import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tickerIntervalFor } from '../../src/core/scheduler'

describe('ticker 三档节奏', () => {
  it('高端沿用空间规则', () => {
    expect(tickerIntervalFor(20_000, 'high')).toBe(20_000)
  })

  it('中端翻倍且至少多留 5 秒', () => {
    expect(tickerIntervalFor(20_000, 'mid')).toBe(40_000)
    expect(tickerIntervalFor(2_000, 'mid')).toBe(7_000)
  })

  it('低端返回 0，调用方据此停表', () => {
    expect(tickerIntervalFor(20_000, 'low')).toBe(0)
  })

  it('非法间隔按 1 秒下限收敛', () => {
    expect(tickerIntervalFor(0, 'high')).toBe(1_000)
    expect(tickerIntervalFor(Number.NaN, 'high')).toBe(1_000)
  })
})

describe('三档动画契约', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/renderer/layout.css'), 'utf8')

  it('中端只保留透明度过渡并关闭阴影模糊', () => {
    expect(css).toContain(".display-root[data-perf='mid']")
    expect(css).toContain('transition-property: opacity !important')
    expect(css).toMatch(/data-perf='mid'[\s\S]*box-shadow: none !important/)
  })

  it('低端关闭全部动画与过渡', () => {
    expect(css).toMatch(/data-perf='low'[\s\S]*animation: none !important/)
    expect(css).toMatch(/data-perf='low'[\s\S]*transition: none !important/)
  })
})

