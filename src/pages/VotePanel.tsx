import { SLOTS } from '../core/model'
import type { Widget } from '../core/model'
import { parseVoteOptions, pollIdOf, tallyVotes } from '../core/votes'
import { ME_ID } from '../data/seed'
import { useSpaceStore } from '../stores/spaceStore'

export function VotePanel() {
  const spec = useSpaceStore((state) => state.spec)
  const events = useSpaceStore((state) => state.events)
  const sendVote = useSpaceStore((state) => state.sendVote)

  if (!spec) return null

  const votes = SLOTS.flatMap((slot) => spec.slots[slot]).filter(
    (widget): widget is Widget => widget.type === 'vote',
  )

  if (votes.length === 0) return null

  return (
    <section className="rounded-3xl bg-[var(--surface)] p-5">
      <p className="text-xs tracking-[0.18em] text-[var(--muted)]">投票</p>

      <ul className="mt-3 space-y-4">
        {votes.map((widget) => {
          const options = parseVoteOptions(widget.props.options)
          const question =
            typeof widget.props.question === 'string' ? widget.props.question : '投票'
          const tally = tallyVotes(events, pollIdOf(widget), ME_ID)

          return (
            <li key={widget.id}>
              <p className="text-sm">{question}</p>

              <div className="mt-2 grid gap-2">
                {options.map((option) => {
                  const selected = tally.mine === option
                  const count = tally.counts[option] ?? 0

                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => sendVote(pollIdOf(widget), option)}
                      aria-pressed={selected}
                      className={`flex min-h-10 items-center justify-between gap-3 rounded-xl px-4 text-left text-sm ${
                        selected
                          ? 'bg-[var(--accent)] text-[var(--bg)]'
                          : 'bg-[var(--bg)] text-[var(--text)]'
                      }`}
                    >
                      <span>{option}</span>
                      <span className="text-[11px] opacity-70">{count} 票</span>
                    </button>
                  )
                })}
              </div>

              <p className="mt-2 text-[11px] text-[var(--muted)]">
                {tally.total > 0 ? `共 ${tally.total} 人参与` : '还没有人投票'}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
