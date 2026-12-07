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
  const cloud = useSpaceStore((state) => state.cloud)
  const status = useSpaceStore((state) => state.status)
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
      className="relative h-[100dvh] w-full select-none overflow-hidden bg-[var(--bg)] text-[var(--text)]"
    >
      <SlotLayout spec={spec} space={space} />

      {cloud && status !== 'online' ? (
        <div className="pointer-events-none absolute right-4 top-4 z-10 rounded-full bg-[var(--surface)] px-3 py-1 text-[11px] text-[var(--muted)]">
          {status === 'connecting' ? '正在连接云端' : '云端已断开 · 保留最后一帧'}
        </div>
      ) : null}
    </main>
  )
}
