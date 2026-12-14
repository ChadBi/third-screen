import type { Member, MessageEvent, SpaceEvent } from './model'
import { rankEvents } from './scoring'

export interface BoardFeedItem {
  id: string
  text: string
  authorId: string
  authorName: string
  createdAt: number
  priority: MessageEvent['priority']
}

export interface BoardFeedOptions {
  order: 'score' | 'latest'
  now: number
  /** 1–5，默认 5；ticker 区域渲染时会再收敛到 1。 */
  limit?: number
}

const MAX_FEED_ITEMS = 5

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 屏端可见留言：private 永不出现在 feed（D022），
 * present 只在有人在场时出现，被移除成员的历史留言自动退出。
 */
export function visibleBoardMessages(events: SpaceEvent[], members: Member[]): MessageEvent[] {
  const memberIds = new Set(members.map((member) => member.id))
  const hasPresent = members.some((member) => member.presence === 'here')

  return events.filter((event): event is MessageEvent => {
    if (event.type !== 'message') return false
    if (!memberIds.has(event.authorId)) return false
    if (event.visibility === 'private') return false
    if (event.visibility === 'present' && !hasPresent) return false
    return true
  })
}

/** board 的 feed 排序；评分公式沿用 v1，不在这里另写一套（D009）。 */
export function boardFeedItems(
  events: SpaceEvent[],
  members: Member[],
  options: BoardFeedOptions,
): BoardFeedItem[] {
  const messages = visibleBoardMessages(events, members)
  const ordered =
    options.order === 'latest'
      ? [...messages].sort((left, right) => right.createdAt - left.createdAt)
      : rankEvents(messages, members, options.now).map((entry) => entry.event as MessageEvent)

  const memberIndex = new Map(members.map((member) => [member.id, member]))
  const limit = clamp(options.limit ?? MAX_FEED_ITEMS, 1, 200)

  return ordered.slice(0, limit).map((message) => ({
    id: message.id,
    text: message.payload.text,
    authorId: message.authorId,
    authorName: memberIndex.get(message.authorId)?.name ?? '已移除成员',
    createdAt: message.createdAt,
    priority: message.priority,
  }))
}

/** 静默时段只显示紧急留言计数（D021 / BRD-07）。 */
export function urgentBoardCount(events: SpaceEvent[], members: Member[], now: number): number {
  const windowMs = 15 * 60_000
  return visibleBoardMessages(events, members).filter(
    (message) => message.priority === 'urgent' && now - message.createdAt < windowMs,
  ).length
}

export function authorInitial(name: string): string {
  const trimmed = name.trim()
  return trimmed ? Array.from(trimmed)[0] ?? '' : ''
}

export function relativeTime(now: number, at: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.floor(hours / 24)} 天前`
}
