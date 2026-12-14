import { describe, expect, it } from 'vitest'
import {
  authorInitial,
  boardFeedItems,
  relativeTime,
  urgentBoardCount,
  visibleBoardMessages,
} from '../../src/core/board'
import type { Member, MessageEvent, SpaceEvent } from '../../src/core/model'
import { boardManifest } from '../../src/widgets/board/manifest'

const NOW = 1_800_000_000_000

function member(id: string, name: string, presence: Member['presence'] = 'here'): Member {
  return {
    id,
    name,
    role: 'member',
    presence,
    sharePresence: true,
    fairnessCredit: 0,
  }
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

const MEMBERS = [member('m1', '小北'), member('m2', '阿岚', 'away')]

describe('board 配置校验', () => {
  it('strict props 与范围约束', () => {
    expect(boardManifest.props.safeParse({ html: '<b>x</b>' }).success).toBe(false)
    expect(boardManifest.props.safeParse({ maxItems: 0 }).success).toBe(false)
    expect(boardManifest.props.safeParse({ maxItems: 6 }).success).toBe(false)
    expect(boardManifest.props.safeParse({ rotateSec: 4 }).success).toBe(false)
    expect(boardManifest.props.safeParse({ rotateSec: 3601 }).success).toBe(false)
  })

  it('默认值符合规格', () => {
    const result = boardManifest.props.safeParse({})
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data.source).toBe('static')
    expect(result.data.rotateSec).toBe(20)
    expect(result.data.maxItems).toBe(1)
  })

  it('静态文本按纯文本保存，不解析 HTML', () => {
    const raw = '<script>alert(1)</script>'
    const result = boardManifest.props.safeParse({ text: raw })
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data.text).toBe(raw)
  })
})

describe('board feed 隐私与排序', () => {
  it('BRD-04：private 留言永不出现在 feed', () => {
    const events: SpaceEvent[] = [
      message('public', '公开'),
      message('private', '只有我能看到', { visibility: 'private' }),
    ]
    const visible = visibleBoardMessages(events, MEMBERS)
    expect(visible.map((event) => event.id)).toEqual(['public'])

    const feed = boardFeedItems(events, MEMBERS, { order: 'score', now: NOW })
    expect(feed.map((item) => item.text)).toEqual(['公开'])
  })

  it('present 留言只在有人在场时出现', () => {
    const events = [message('present', '在场可见', { visibility: 'present' })]
    expect(visibleBoardMessages(events, [member('m1', '小北', 'away')])).toHaveLength(0)
    expect(visibleBoardMessages(events, MEMBERS)).toHaveLength(1)
  })

  it('被移除成员的留言退出 feed', () => {
    const events = [message('ghost', '旧成员', { authorId: 'gone' })]
    expect(boardFeedItems(events, MEMBERS, { order: 'score', now: NOW })).toHaveLength(0)
  })

  it('maxItems 限制在 1–5，score 与 latest 两种排序都可用', () => {
    const events = Array.from({ length: 8 }, (_, index) =>
      message(`m${index}`, `第 ${index} 条`, { at: NOW - index * 1_000 }),
    )

    const scored = boardFeedItems(events, MEMBERS, { order: 'score', now: NOW })
    expect(scored).toHaveLength(5)

    const latest = boardFeedItems(events, MEMBERS, { order: 'latest', now: NOW })
    expect(latest[0]?.text).toBe('第 0 条')
    expect(latest).toHaveLength(5)

    expect(boardFeedItems(events, MEMBERS, { order: 'score', now: NOW, limit: 0 })).toHaveLength(1)
    expect(boardFeedItems(events, MEMBERS, { order: 'score', now: NOW, limit: 2 })).toHaveLength(2)
  })

  it('评分排序优先展示紧急留言', () => {
    const events = [
      message('normal', '普通', { at: NOW - 60_000 }),
      message('urgent', '紧急', { priority: 'urgent', at: NOW - 60_000 }),
    ]
    const feed = boardFeedItems(events, MEMBERS, { order: 'score', now: NOW })
    expect(feed[0]?.text).toBe('紧急')
  })

  it('静默时段只统计 15 分钟内的可见紧急留言', () => {
    const events = [
      message('fresh', '刚发', { priority: 'urgent', at: NOW - 5 * 60_000 }),
      message('old', '过期', { priority: 'urgent', at: NOW - 20 * 60_000 }),
      message('private', '私密', {
        priority: 'urgent',
        visibility: 'private',
        at: NOW - 60_000,
      }),
    ]
    expect(urgentBoardCount(events, MEMBERS, NOW)).toBe(1)
  })

  it('作者缩写与相对时间不超过 10 字', () => {
    expect(authorInitial('小北')).toBe('小')
    expect(authorInitial('')).toBe('')
    expect(relativeTime(NOW, NOW - 10_000)).toBe('刚刚')
    expect(relativeTime(NOW, NOW - 5 * 60_000)).toBe('5 分钟前')
    expect(relativeTime(NOW, NOW - 2 * 60 * 60_000)).toBe('2 小时前')
  })
})
