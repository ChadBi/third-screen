import type { BoardFeedItem } from './board'
import { localDateKey } from './dates'
import type { PerfTier } from './spec/types'

/**
 * 聊天墙（D054）：与 board 共用 feed，但按时间正序展示，
 * private 留言在进入 feed 前已被过滤，这里不会再接触私有数据。
 */
export interface ChatWallConfig {
  maxMessages: number
  filter: 'all' | 'today'
  showAvatar: boolean
  showTime: boolean
  groupByDay: boolean
  autoScroll: boolean
  emptyText: string
}

export interface ChatWallPolicy {
  limit: number
  showAvatar: boolean
  showTime: boolean
  groupByDay: boolean
  autoScroll: boolean
}

export interface ChatWallGroup {
  key: string
  label: string
  items: BoardFeedItem[]
}

/** 低配只保留最近 5 条，关闭分组与自动滚动，信息层级不变。 */
export function chatWallPolicy(config: ChatWallConfig, perfTier: PerfTier): ChatWallPolicy {
  const low = perfTier === 'low'
  return {
    limit: low ? Math.min(5, config.maxMessages) : config.maxMessages,
    showAvatar: config.showAvatar,
    showTime: config.showTime,
    groupByDay: low ? false : config.groupByDay,
    autoScroll: low ? false : config.autoScroll,
  }
}

function isToday(item: BoardFeedItem, now: number): boolean {
  return localDateKey(item.createdAt) === localDateKey(now)
}

/**
 * 按时间正序（旧→新），只保留最近 `limit` 条。
 * 过滤发生在取最近 N 条之前，避免“今天”被旧消息占满。
 */
export function chatWallMessages(
  feed: BoardFeedItem[],
  config: Pick<ChatWallConfig, 'filter' | 'maxMessages'>,
  now: number,
): BoardFeedItem[] {
  const limit = Math.min(50, Math.max(1, Math.round(config.maxMessages)))
  const pool = config.filter === 'today' ? feed.filter((item) => isToday(item, now)) : feed
  return [...pool]
    .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
    .slice(-limit)
}

function dateParts(key: string): { month: number; day: number } {
  const [, month, day] = key.split('-').map(Number)
  return { month: month ?? 0, day: day ?? 0 }
}

/** 相对时间不超过 6 字；跨年只给月-日，避免“365 天前”这类噪声。 */
export function chatTimeLabel(now: number, at: number): string {
  const diff = Math.max(0, now - at)
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时`

  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} 天`

  const { month, day } = dateParts(localDateKey(at))
  return `${month}-${day}`
}

/** 分组标题：今天 / 昨天 / 月-日。 */
export function chatDayLabel(dateKey: string, now: number): string {
  if (dateKey === localDateKey(now)) return '今天'
  if (dateKey === localDateKey(now - 86_400_000)) return '昨天'
  const { month, day } = dateParts(dateKey)
  return `${month}-${day}`
}

/** 只在 groupByDay 打开时使用；保持输入顺序，不重新排序。 */
export function groupChatByDay(messages: BoardFeedItem[], now: number): ChatWallGroup[] {
  const groups: ChatWallGroup[] = []
  for (const item of messages) {
    const key = localDateKey(item.createdAt)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(item)
    else groups.push({ key, label: chatDayLabel(key, now), items: [item] })
  }
  return groups
}
