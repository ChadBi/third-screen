import { useEffect } from 'react'
import type { CSSProperties } from 'react'
import { SlotLayout } from '../renderer/SlotLayout'
import { useSpaceStore } from '../stores/spaceStore'

type ThemeVars = CSSProperties & {
  '--font-scale'?: string
  '--accent'?: string
}

export function DisplayPage() {
  const space = useSpaceStore((state) => state.space)
  const spec = useSpaceStore((state) => state.spec)
  const init = useSpaceStore((state) => state.init)

  useEffect(() => {
    init()
  }, [init])

  if (!space || !spec) {
    return <div className="h-[100dvh] w-full bg-[var(--bg)]" />
  }

  const style: ThemeVars = {
    '--font-scale': String(spec.theme.fontScale),
    '--accent': spec.theme.accent ?? 'var(--accent)',
  }

  return (
    <main
      data-theme={spec.theme.mode}
      style={style}
      className="h-[100dvh] w-full select-none overflow-hidden bg-[var(--bg)] text-[var(--text)]"
    >
      <SlotLayout spec={spec} space={space} />
    </main>
  )
}
