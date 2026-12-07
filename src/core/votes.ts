import type { SpaceEvent, VoteEvent, Widget, WidgetPropValue } from './model'

export interface VoteTally {
  counts: Record<string, number>
  total: number
  mine: string | null
}

/** 没有显式 pollId 时用组件 id，保证同一块屏的所有端指向同一个投票。 */
export function pollIdOf(widget: Widget): string {
  const value = widget.props.pollId
  return typeof value === 'string' && value ? value : widget.id
}

/** 投票选项用换行或竖线分隔，模板与 AI 都按同一规则解析。 */
export function parseVoteOptions(raw: WidgetPropValue | undefined): string[] {
  if (typeof raw !== 'string') return []
  return raw
    .split(/\r?\n|\|/)
    .map((item) => item.trim())
    .filter(Boolean)
}

/**
 * 一人一票且后投覆盖前投：按时间倒序，只统计每位成员在该投票里的最新选择。
 */
export function tallyVotes(
  events: SpaceEvent[],
  pollId: string,
  memberId?: string,
): VoteTally {
  const votes = events
    .filter(
      (event): event is VoteEvent =>
        event.type === 'vote' && event.payload.pollId === pollId,
    )
    .slice()
    .sort((left, right) => right.createdAt - left.createdAt)

  const counted = new Set<string>()
  const counts: Record<string, number> = {}
  let mine: string | null = null

  for (const event of votes) {
    if (counted.has(event.authorId)) continue
    counted.add(event.authorId)

    const choice = event.payload.choice
    counts[choice] = (counts[choice] ?? 0) + 1
    if (memberId && event.authorId === memberId) mine = choice
  }

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0)
  return { counts, total, mine }
}
