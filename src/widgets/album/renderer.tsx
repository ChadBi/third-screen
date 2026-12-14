import { useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { AlbumWidget } from '../AlbumWidget'

export default function AlbumRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()

  return (
    <AlbumWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      silent={runtime.silent}
      mode={runtime.mode}
    />
  )
}
