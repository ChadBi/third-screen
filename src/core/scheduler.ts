import type { MessageEvent, RuleSet, ScreenSpec, Space, SpaceEvent } from './model'
import type { PerfTier } from './spec/types'
import { rankEvents } from './scoring'

export const TICKER_MAX = 5
export const URGENT_WINDOW_MS = 15 * 60_000

/**
 * v1 ticker 的三档节奏：低端不轮播（返回 0 让调用方停表），
 * 中端翻倍并至少多留 5 秒，高端沿用空间规则。
 */
export function tickerIntervalFor(intervalMs: number, tier: PerfTier): number {
  const raw = Number.isFinite(intervalMs) ? Math.round(intervalMs) : 1_000
  const safe = Math.max(1_000, raw)
  if (tier === 'low') return 0
  if (tier === 'mid') return Math.max(safe * 2, safe + 5_000)
  return safe
}

export function hasPresentMember(space: Space): boolean {
  return space.members.some((member) => member.presence === 'here')
}

/** private 永不上屏；present 只在有人在场时上屏。 */
export function isEventVisible(event: SpaceEvent, space: Space): boolean {
  if (event.visibility === 'private') return false
  if (event.visibility === 'present') return hasPresentMember(space)
  return true
}

/** 按评分选出最多 5 条可展示留言；被移除成员的历史留言自动退出。 */
export function visibleMessages(space: Space, events: SpaceEvent[], now: number): MessageEvent[] {
  const memberIds = new Set(space.members.map((member) => member.id))
  const candidates = events.filter(
    (event): event is MessageEvent =>
      event.type === 'message' && memberIds.has(event.authorId) && isEventVisible(event, space),
  )

  return rankEvents(candidates, space.members, now)
    .map((entry) => entry.event as MessageEvent)
    .slice(0, TICKER_MAX)
}

/**
 * 调度器只改快层：把当前轮到的留言写进 ticker 的 note 组件，
 * 不修改落库的 Schema，保证慢层不被事件污染。
 */
export function deriveTickerSpec(
  spec: ScreenSpec,
  space: Space,
  events: SpaceEvent[],
  now: number,
  offset: number,
): ScreenSpec {
  const messages = visibleMessages(space, events, now)
  if (messages.length === 0) return spec

  // 新内容先上屏，其余按评分轮播；避免历史公平分把刚发的留言压到很久之后。
  const latest = messages.reduce((current, item) =>
    item.createdAt > current.createdAt ? item : current,
  )
  const ordered = [latest, ...messages.filter((item) => item.id !== latest.id)]
  const message = ordered[((offset % ordered.length) + ordered.length) % ordered.length]
  const text = message.payload.text.slice(0, 24)
  const ticker = spec.slots.ticker
  const index = ticker.findIndex((widget) => widget.type === 'note')

  if (index === -1) {
    return {
      ...spec,
      slots: {
        ...spec.slots,
        ticker: [
          ...ticker,
          {
            id: `w-live-${message.id}`,
            type: 'note',
            slot: 'ticker',
            props: { text },
            visibility: 'space',
          },
        ],
      },
    }
  }

  return {
    ...spec,
    slots: {
      ...spec.slots,
      ticker: ticker.map((widget, current) =>
        current === index ? { ...widget, props: { ...widget.props, text } } : widget,
      ),
    },
  }
}

function parseMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/** 静默时段按设备本地时间判断，支持跨午夜。 */
export function isQuietHours(now: number, rules: RuleSet): boolean {
  const start = parseMinutes(rules.quietStart)
  const end = parseMinutes(rules.quietEnd)
  if (start === null || end === null || start === end) return false

  const date = new Date(now)
  const minutes = date.getHours() * 60 + date.getMinutes()

  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end
}

export interface QuietState {
  active: boolean
  sleeping: number
  queuedUrgent: number
  wakeMessage: MessageEvent | null
}

export function getQuietState(space: Space, events: SpaceEvent[], now: number): QuietState {
  if (!isQuietHours(now, space.rules)) {
    return { active: false, sleeping: 0, queuedUrgent: 0, wakeMessage: null }
  }

  const memberIds = new Set(space.members.map((member) => member.id))
  const sleeping = space.members.filter((member) => member.presence === 'sleeping').length
  const urgent = events.filter(
    (event): event is MessageEvent =>
      event.type === 'message' &&
      event.priority === 'urgent' &&
      memberIds.has(event.authorId) &&
      isEventVisible(event, space) &&
      now - event.createdAt < URGENT_WINDOW_MS,
  )

  const wakeMessage =
    urgent
      .filter((event) => event.payload.wake)
      .sort((left, right) => right.createdAt - left.createdAt)[0] ?? null

  return {
    active: true,
    sleeping,
    queuedUrgent: urgent.length - (wakeMessage ? 1 : 0),
    wakeMessage,
  }
}
