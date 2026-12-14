import { describe, expect, it } from 'vitest'
import { dataSourceById } from '../../src/core/data/sources'
import {
  QUOTE_FALLBACK,
  QUOTE_LIBRARIES,
  dailyQuoteIndex,
  hashQuoteSeed,
  quoteDateLabel,
  quoteLibrary,
  quoteView,
  resolveQuote,
} from '../../src/core/quote'
import type { QuoteConfig } from '../../src/core/quote'
import { dailyQuoteManifest } from '../../src/widgets/daily-quote/manifest'

const CONFIG = dailyQuoteManifest.props.parse({}) as QuoteConfig

describe('daily-quote 配置与注册', () => {
  it('默认值与 spec 一致', () => {
    expect(CONFIG).toMatchObject({
      libraryId: 'default',
      mode: 'daily',
      text: '',
      showAuthor: true,
      showDate: false,
    })
  })

  it('libraryId 只接受小写 id；句子最长 60 字', () => {
    expect(dailyQuoteManifest.props.safeParse({ libraryId: 'calm' }).success).toBe(true)
    expect(dailyQuoteManifest.props.safeParse({ libraryId: 'Calm' }).success).toBe(false)
    expect(dailyQuoteManifest.props.safeParse({ text: 'x'.repeat(61) }).success).toBe(false)
    expect(dailyQuoteManifest.props.safeParse({ text: 'x'.repeat(60) }).success).toBe(true)
  })

  it('未知字段与超长空态被拒绝；数据源本机存储', () => {
    expect(dailyQuoteManifest.props.safeParse({ style: 'big' }).success).toBe(false)
    expect(dailyQuoteManifest.props.safeParse({ emptyText: 'x'.repeat(25) }).success).toBe(false)
    expect(dailyQuoteManifest.data).toEqual(['quote', 'static'])
    expect(dataSourceById('quote')).toMatchObject({ privacy: 'local', requires: ['storage'] })
  })

  it('内置句库结构完整，文案与出处不超限', () => {
    const libraries = Object.values(QUOTE_LIBRARIES)
    expect(libraries.length).toBeGreaterThanOrEqual(3)
    for (const library of libraries) {
      expect(library.quotes.length).toBeGreaterThan(0)
      for (const quote of library.quotes) {
        expect(quote.text.trim().length).toBeGreaterThan(0)
        expect(quote.text.length).toBeLessThanOrEqual(60)
        expect(quote.author.length).toBeLessThanOrEqual(12)
      }
    }
    expect(QUOTE_FALLBACK).toHaveLength(3)
  })
})

describe('daily-quote 每日选取', () => {
  it('同一天 + 同库稳定，跨天变化', () => {
    const first = resolveQuote(CONFIG, '2026-12-15')
    const second = resolveQuote(CONFIG, '2026-12-15')
    expect(first.quote).toEqual(second.quote)
    expect(first.source).toBe('daily')

    const other = resolveQuote(CONFIG, '2026-12-16')
    expect(other.source).toBe('daily')
  })

  it('同库不同日期分布落在句库范围内', () => {
    const library = QUOTE_LIBRARIES.default
    const texts = new Set<string>()
    for (let day = 1; day <= 12; day += 1) {
      const quote = resolveQuote(CONFIG, `2026-12-${String(day).padStart(2, '0')}`)
      expect(library.quotes.map((item) => item.text)).toContain(quote.quote.text)
      texts.add(quote.quote.text)
    }
    expect(texts.size).toBeGreaterThan(1)
  })

  it('索引稳定且不越界', () => {
    expect(dailyQuoteIndex('2026-12-15', 'default', 10)).toBe(
      dailyQuoteIndex('2026-12-15', 'default', 10),
    )
    expect(hashQuoteSeed('same')).toBe(hashQuoteSeed('same'))
    expect(dailyQuoteIndex('2026-12-15', 'default', 0)).toBe(0)
  })
})

describe('daily-quote 固定句与降级', () => {
  it('fixed + 自定义文本优先', () => {
    const result = resolveQuote(
      { ...CONFIG, mode: 'fixed', text: '  今天也要好好吃饭  ' },
      '2026-12-15',
    )
    expect(result).toEqual({
      quote: { text: '今天也要好好吃饭', author: '' },
      source: 'fixed',
    })
  })

  it('fixed 无文本回退到内置库第一句', () => {
    const result = resolveQuote({ ...CONFIG, mode: 'fixed' }, '2026-12-15')
    expect(result.quote).toEqual(QUOTE_LIBRARIES.default.quotes[0])
    expect(result.source).toBe('daily')
  })

  it('未知句库回退到兜底句，不显示空白', () => {
    const result = resolveQuote({ ...CONFIG, libraryId: 'missing' }, '2026-12-15')
    expect(result.quote).toEqual(QUOTE_FALLBACK[0])
    expect(result.source).toBe('fallback')
    expect(quoteLibrary('missing')).toBeNull()
  })

  it('custom 库使用输入文本；空输入仍回退兜底', () => {
    expect(
      resolveQuote({ ...CONFIG, libraryId: 'custom', text: '自己的句子' }, '2026-12-15').quote.text,
    ).toBe('自己的句子')
    expect(
      resolveQuote({ ...CONFIG, libraryId: 'custom' }, '2026-12-15').source,
    ).toBe('fallback')
  })
})

describe('daily-quote 展示降级', () => {
  it('低配关闭淡入但不改变作者/日期开关', () => {
    const low = quoteView({ ...CONFIG, showDate: true }, 'low')
    const high = quoteView({ ...CONFIG, showDate: true }, 'high')
    expect(low).toEqual({ showAuthor: true, showDate: true, animate: false })
    expect(high.animate).toBe(true)
  })

  it('日期文案本地化', () => {
    expect(quoteDateLabel('2026-12-05')).toBe('12 月 5 日')
    expect(quoteDateLabel('bad')).toBe('bad')
  })
})
