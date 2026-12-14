import { PresenceWidget } from '../PresenceWidget'
import { useSpaceStore } from '../../stores/spaceStore'
import type { BlockProps } from '../../renderer/types'

export default function PresenceRenderer({ props }: BlockProps) {
  const space = useSpaceStore((state) => state.space)

  if (!space) {
    return (
      <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}>
        暂无成员
      </p>
    )
  }

  return <PresenceWidget space={space} props={props} />
}
