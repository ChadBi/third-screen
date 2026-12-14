import { describe, expect, it } from 'vitest'
import { boardFeedItems } from '../../src/core/board'
import type { Member, MessageEvent, SpaceEvent } from '../../src/core/model'
import {
  chatDayLabel,
  chatTimeLabel,
  chatWallMessages,
  chatWallPolicy,
  groupChatByDay,
} from '../../src/core/chatWall'
import { localDateKey } from '../../src/core/dates'
import { dataSourceById } from '../../src/core/data/sources'
import { chatWallManifest } from '../../src/widgets/chat-wall/manifest'

const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime()

function member(id: string, name: string): Member {
  return { id, name, role: 'member', presence: 'here', sharePresence: true, fairnessCredit: 0 }
}

function message(
  id: string,
  text: string,
  options: Partial<MessageEvent> & { at?: number } = {},
): MessageEvent {
  return {
    id,
    type: 'message',
    authorId: options.authorId ?? 'm1',
    createdAt: options.at ?? NOW - 60_000,
    priority: options.priority ?? 'normal',
    visibility: options.visibility ?? 'space',
    payload: { text },
  }
}

function feedOf(events: SpaceEvent[]) {
  return boardFeedItems(events, [member('m1', '小北')], { order: 'latest', now: NOW, limit: 200 })
}

const CONFIG = {
  maxMessages: 12,
  filter: 'all' as const,
  showAvatar: true,
  showTime: true,
  groupByDay: false,
  autoScroll: true,
  emptyText: '还没有人说话',
}

describe('chat-wall 配置与注册', () => {
  it('默认值、边界与 strict props 与规格一致', () => {
    const parsed = chatWallManifest.props.parse({})
    expect(parsed).toMatchObject({ maxMessages: 12, filter: 'all', showAvatar: true })
    expect(chatWallManifest.props.safeParse({ maxMessages: 4 }).success).toBe(false)
    expect(chatWallManifest.props.safeParse({ maxMessages: 51 }).success).toBe(false)
    expect(chatWallManifest.props.safeParse({ html: '<b>x</b>' }).success).toBe(false)
    expect(chatWallManifest.props.safeParse({ emptyText: 'x'.repeat(25) }).success).toBe(false)
  })

  it('复用 feed、public，cost=2 且没有定时器', () => {
    expect(chatWallManifest.data).toEqual(['feed'])
    expect(dataSourceById('feed')?.privacy).toBe('public')
    expect(chatWallManifest.perf).toEqual({ cost: 2, timers: 'none' })
  })
})

describe('chat-wall 排序与隐私', () => {
  it('按时间正序，旧消息在上、最新在下', () => {
    const feed = feedOf([
      message('b', '第二条', { at: NOW - 1_000 }),
      message('a', '第一条', { at: NOW - 5_000 }),
      message('c', '第三条', { at: NOW - 500 }),
    ])
    expect(chatWallMessages(feed, { filter: 'all', maxMessages: 12 }, NOW).map((item) => item.text)).toEqual([
      '第一条',
      '第二条',
      '第三条',
    ])
  })

  it('只保留最近 N 条，且先过滤再截断', () => {
    const events = Array.from({ length: 20 }, (_, index) =>
      message(`m${index}`, `第 ${index} 条`, { at: NOW - index * 60_000 }),
    )
    const feed = feedOf(events)
    const latest = chatWallMessages(feed, { filter: 'all', maxMessages: 5 }, NOW)
    expect(latest).toHaveLength(5)
    expect(latest.at(-1)?.text).toBe('第 0 条')
  })

  it('filter=today 只留今天，昨天的不占位置', () => {
    const feed = feedOf([
      message('today', '今天', { at: NOW - 1_000 }),
      message('yesterday', '昨天', { at: NOW - 86_400_000 }),
    ])
    expect(chatWallMessages(feed, { filter: 'today', maxMessages: 12 }, NOW).map((item) => item.text)).toEqual([
      '今天',
    ])
  })

  it('private 留言在进入 feed 前就被过滤，聊天墙拿不到', () => {
    const feed = feedOf([
      message('public', '公开'),
      message('private', '只有我能看到', { visibility: 'private' }),
    ])
    const items = chatWallMessages(feed, { filter: 'all', maxMessages: 50 }, NOW)
    expect(items.map((item) => item.text)).toEqual(['公开'])
  })
})

describe('chat-wall 时间与低配', () => {
  it('相对时间不超过 6 字', () => {
    expect(chatTimeLabel(NOW, NOW - 10_000)).toBe('刚刚')
    expect(chatTimeLabel(NOW, NOW - 5 * 60_000)).toBe('5 分钟')
    expect(chatTimeLabel(NOW, NOW - 3 * 3_600_000)).toBe('3 小时')
    expect(chatTimeLabel(NOW, NOW - 30 * 86_400_000).length).toBeLessThanOrEqual(6)
  })

  it('按日分组标签正确', () => {
    const todayKey = localDateKey(NOW)
    expect(chatDayLabel(todayKey, NOW)).toBe('今天')
    expect(chatDayLabel(localDateKey(NOW - 86_400_000), NOW)).toBe('昨天')

    const feed = feedOf([
      message('a', '昨天', { at: NOW - 86_400_000 }),
      message('b', '今天', { at: NOW - 1_000 }),
    ])
    const groups = groupChatByDay(chatWallMessages(feed, { filter: 'all', maxMessages: 12 }, NOW), NOW)
    expect(groups.map((group) => group.label)).toEqual(['昨天', '今天'])
  })

  it('低配最近 5 条、关闭分组与自动滚动', () => {
    const policy = chatWallPolicy({ ...CONFIG, maxMessages: 30, groupByDay: true }, 'low')
    expect(policy.limit).toBe(5)
    expect(policy.groupByDay).toBe(false)
    expect(policy.autoScroll).toBe(false)
    expect(policy.showAvatar).toBe(true)
  })

  it('空 feed 与空分组不产生占位消息', () => {
    expect(chatWallMessages([], { filter: 'all', maxMessages: 12 }, NOW)).toEqual([])
    expect(groupChatByDay([], NOW)).toEqual([])
  })

  it('maxMessages 在核心层收敛到 1–50', () => {
    const feed = feedOf(
      Array.from({ length: 60 }, (_, index) =>
        message(`m${index}`, `第 ${index} 条`, { at: NOW - index * 1_000 }),
      ),
    )
    expect(chatWallMessages(feed, { filter: 'all', maxMessages: 999 }, NOW)).toHaveLength(50)
    expect(chatWallMessages(feed, { filter: 'all', maxMessages: 0 }, NOW)).toHaveLength(1)
  })

  it('今天没有消息时不回退到旧消息', () => {
    const feed = feedOf([message('old', '上周', { at: NOW - 7 * 86_400_000 })])
    expect(chatWallMessages(feed, { filter: 'today', maxMessages: 12 }, NOW)).toEqual([])
  })
})
