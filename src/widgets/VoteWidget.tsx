import type { Widget } from '../core/model'
import { parseVoteOptions, pollIdOf, tallyVotes } from '../core/votes'
import { ME_ID } from '../data/seed'
import { useSpaceStore } from '../stores/spaceStore'

export function VoteWidget({ widget }: { widget: Widget }) {
  const events = useSpaceStore((state) => state.events)

  const question = typeof widget.props.question === 'string' ? widget.props.question : '投票'
  const options = parseVoteOptions(widget.props.options)
  const pollId = pollIdOf(widget)

  if (options.length === 0) {
    return (
      <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}>
        {question} · 选项待设置
      </p>
    )
  }

  const tally = tallyVotes(events, pollId, ME_ID)

  return (
    <div className="flex h-full min-h-0 flex-col justify-center">
      <p
        className="font-medium"
        style={{ fontSize: 'calc(3.6 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {question}
      </p>

      <ul className="mt-[1.6vw] space-y-[1.1vw]">
        {options.map((option) => {
          const count = tally.counts[option] ?? 0
          const percent = tally.total > 0 ? Math.round((count / tally.total) * 100) : 0

          return (
            <li key={option} className="relative overflow-hidden rounded-xl bg-[var(--surface)]">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-[var(--accent)] opacity-25"
                style={{ width: `${percent}%` }}
              />
              <div className="relative flex items-center justify-between gap-[2vw] px-[2.2vw] py-[1.2vw]">
                <span
                  className={tally.mine === option ? 'font-medium' : undefined}
                  style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
                >
                  {option}
                  {tally.mine === option ? ' · 我投的' : ''}
                </span>
                <span
                  className="text-[var(--muted)]"
                  style={{ fontSize: 'calc(2.4 * var(--fsu) * var(--font-scale, 1))' }}
                >
                  {count} 票
                </span>
              </div>
            </li>
          )
        })}
      </ul>

      <p
        className="mt-[1.2vw] text-[var(--muted)]"
        style={{ fontSize: 'calc(2.1 * var(--fsu) * var(--font-scale, 1))' }}
      >
        {tally.total > 0 ? `共 ${tally.total} 人参与` : '在控制端投票'}
      </p>
    </div>
  )
}
