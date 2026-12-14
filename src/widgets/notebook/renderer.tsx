import { useWidgetRuntime } from '../../renderer/runtime'
import type { BlockProps } from '../../renderer/types'
import { NotebookWidget } from '../NotebookWidget'

export default function NotebookRenderer({ props, size, role }: BlockProps) {
  const runtime = useWidgetRuntime()

  return (
    <NotebookWidget
      props={props}
      size={size}
      role={role}
      perfTier={runtime.perfTier}
      canWrite={runtime.canWrite}
      mode={runtime.mode}
    />
  )
}
