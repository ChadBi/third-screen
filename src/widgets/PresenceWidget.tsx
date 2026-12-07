import type { Presence, Space, WidgetPropValue } from '../core/model'

const presenceLabel: Record<Presence, string> = {
  here: '在',
  away: '出门',
  sleeping: '睡',
}

const presenceColor: Record<Presence, string> = {
  here: 'var(--success)',
  away: 'var(--muted)',
  sleeping: 'var(--warn)',
}

const etaFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function describe(member: Space['members'][number]): string {
  if (member.presence === 'away' && member.eta) {
    return `预计 ${etaFormatter.format(member.eta)} 回`
  }
  return presenceLabel[member.presence]
}

interface PresenceWidgetProps {
  space: Space
  props: Record<string, WidgetPropValue>
}

export function PresenceWidget({ space, props }: PresenceWidgetProps) {
  const hereCount = space.members.filter((member) => member.presence === 'here').length

  if (props.show === 'count') {
    return (
      <div className="flex h-full flex-col justify-center">
        <p
          className="text-[var(--muted)]"
          style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
        >
          现在
        </p>
        <div className="mt-[0.8vw] flex items-baseline gap-[1vw]">
          <span
            className="font-light tracking-[-0.03em]"
            style={{ fontSize: 'calc(8 * var(--fsu) * var(--font-scale, 1))', lineHeight: 1 }}
          >
            {hereCount}
          </span>
          <span
            className="text-[var(--muted)]"
            style={{ fontSize: 'calc(3 * var(--fsu) * var(--font-scale, 1))' }}
          >
            / {space.members.length} 人在
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-center">
      <p
        className="text-[var(--muted)]"
        style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
      >
        现在 {hereCount}/{space.members.length} 人在
      </p>

      <ul className="mt-[2vw] grid grid-cols-2 gap-x-[3vw] gap-y-[2vw]">
        {space.members.map((member) => (
          <li key={member.id} className="flex items-center gap-[1.4vw]">
            <span
              className="inline-block size-[1.6vw] min-h-2 min-w-2 shrink-0 rounded-full"
              style={{ background: presenceColor[member.presence] }}
              aria-hidden="true"
            />
            <span style={{ fontSize: 'calc(4.2 * var(--fsu) * var(--font-scale, 1))' }}>
              {member.name}
            </span>
            <span
              className="text-[var(--muted)]"
              style={{ fontSize: 'calc(2.4 * var(--fsu) * var(--font-scale, 1))' }}
            >
              {describe(member)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
