import type { PerfTier } from './spec/types'

/**
 * 每日一句（D047）：内置句库随应用打包，不联网、不调模型。
 * 选取是纯函数：同一天 + 同一库 = 同一句，跨设备一致。
 */
export interface Quote {
  text: string
  author: string
}

export interface QuoteLibrary {
  id: string
  title: string
  quotes: Quote[]
}

export interface QuoteConfig {
  libraryId: string
  mode: 'daily' | 'fixed'
  text: string
  showAuthor: boolean
  showDate: boolean
  emptyText: string
}

const DEFAULT_QUOTES: Quote[] = [
  { text: '把今天过好，就是最小的确定性。', author: '起居注' },
  { text: '慢一点，也是在往前走。', author: '山径' },
  { text: '先做完，再做好。', author: '工位手记' },
  { text: '屋子干净了，心也会松一点。', author: '日常' },
  { text: '认真吃饭，认真休息。', author: '长辈的话' },
  { text: '不必事事周全，先照顾眼前。', author: '睡前一句' },
  { text: '今天的难，明天会小一点。', author: '旧日历' },
  { text: '把窗打开，换一口新空气。', author: '晨间' },
  { text: '能开始，就已经过半。', author: '自习室' },
  { text: '留一点空白给意外的好事。', author: '闲笔' },
  { text: '稳稳地做，时间会看见。', author: '匠人语' },
  { text: '日子是自己的，不必演给别人。', author: '深夜电台' },
]

const CALM_QUOTES: Quote[] = [
  { text: '心静下来，事就清楚一半。', author: '静坐' },
  { text: '先呼吸，再回答。', author: '情绪课' },
  { text: '不急着证明，也不急着否定。', author: '缓一缓' },
  { text: '让情绪过去，再决定要不要说。', author: '夜航' },
  { text: '今天只解决今天的事。', author: '床头' },
  { text: '把力气留给值得的地方。', author: '分寸' },
]

const WORK_QUOTES: Quote[] = [
  { text: '先写下来，思路才会出现。', author: '工作台' },
  { text: '一次只做一件事。', author: '专注' },
  { text: '完成比完美更接近结果。', author: '迭代' },
  { text: '把大问题拆成下一步。', author: '方法' },
  { text: '先对齐目标，再讨论做法。', author: '协作' },
]

export const QUOTE_LIBRARIES: Record<string, QuoteLibrary> = {
  default: { id: 'default', title: '日常', quotes: DEFAULT_QUOTES },
  calm: { id: 'calm', title: '安静', quotes: CALM_QUOTES },
  work: { id: 'work', title: '工作', quotes: WORK_QUOTES },
}

/** 句库缺失或损坏时的兜底，保证屏上不出现空白。 */
export const QUOTE_FALLBACK: Quote[] = DEFAULT_QUOTES.slice(0, 3)

export function quoteLibrary(id: string): QuoteLibrary | null {
  return QUOTE_LIBRARIES[id] ?? null
}

/** FNV-1a：稳定、无依赖，日期与库 id 相同即结果相同。 */
export function hashQuoteSeed(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function dailyQuoteIndex(dateKey: string, libraryId: string, length: number): number {
  if (length <= 0) return 0
  return hashQuoteSeed(`${dateKey}:${libraryId}`) % length
}

export interface ResolvedQuote {
  quote: Quote
  source: 'fixed' | 'daily' | 'fallback'
}

/**
 * fixed 且用户写了文本 → 固定句；daily → 按日期确定性轮换；
 * 自定义库只有一个输入框，因此空 text 时回退内置库，绝不编造。
 */
export function resolveQuote(config: QuoteConfig, dateKey: string): ResolvedQuote {
  const text = config.text.trim()
  const library = quoteLibrary(config.libraryId)

  if (config.mode === 'fixed') {
    if (text) return { quote: { text: text.slice(0, 60), author: '' }, source: 'fixed' }
    const first = library?.quotes[0] ?? QUOTE_FALLBACK[0]
    return { quote: first, source: library ? 'daily' : 'fallback' }
  }

  const pool = library?.quotes.length ? library.quotes : null
  if (pool) {
    const index = dailyQuoteIndex(dateKey, library?.id ?? config.libraryId, pool.length)
    const quote = pool[index] ?? pool[0]
    return quote ? { quote, source: 'daily' } : { quote: QUOTE_FALLBACK[0], source: 'fallback' }
  }

  if (config.libraryId === 'custom' && text) {
    return { quote: { text: text.slice(0, 60), author: '' }, source: 'fixed' }
  }

  return { quote: QUOTE_FALLBACK[0], source: 'fallback' }
}

export interface QuoteView {
  showAuthor: boolean
  showDate: boolean
  /** 低配关闭淡入；文本本身始终静态。 */
  animate: boolean
}

export function quoteView(config: QuoteConfig, perfTier: PerfTier): QuoteView {
  return {
    showAuthor: config.showAuthor,
    showDate: config.showDate,
    animate: perfTier !== 'low',
  }
}

export function quoteDateLabel(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) return dateKey
  return `${Number(match[2])} 月 ${Number(match[3])} 日`
}
