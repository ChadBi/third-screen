import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { SlotLayout } from '../renderer/SlotLayout'
import { useSpaceStore } from '../stores/spaceStore'

type ThemeVars = CSSProperties & {
  '--font-scale'?: string
  '--accent'?: string
}

const EXAMPLES = [
  '把屏做成深夜模式，只留时间和一句晚安',
  '现在谁在宿舍',
  '换个暖一点的配色',
]

const sourceLabel = { preset: '初始', ai: 'AI', manual: '手动' } as const

export function AiPanel() {
  const space = useSpaceStore((state) => state.space)
  const mode = useSpaceStore((state) => state.mode)
  const cloud = useSpaceStore((state) => state.cloud)
  const busy = useSpaceStore((state) => state.aiBusy)
  const error = useSpaceStore((state) => state.aiError)
  const notice = useSpaceStore((state) => state.aiNotice)
  const candidate = useSpaceStore((state) => state.aiCandidate)
  const compilePrompt = useSpaceStore((state) => state.compilePrompt)
  const applyAiCandidate = useSpaceStore((state) => state.applyAiCandidate)
  const undoMode = useSpaceStore((state) => state.undoMode)

  const [draft, setDraft] = useState('')
  const [slow, setSlow] = useState(false)
  const previewRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.25)

  useEffect(() => {
    if (!busy) return

    const timer = setTimeout(() => setSlow(true), 5_000)
    return () => clearTimeout(timer)
  }, [busy])

  useEffect(() => {
    const node = previewRef.current
    if (!node) return

    const update = () => {
      const viewportWidth = typeof window === 'undefined' ? 390 : window.innerWidth
      setScale(Math.min(1, node.clientWidth / Math.max(viewportWidth, 1)))
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    window.addEventListener('resize', update)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [candidate])

  if (!space) return null

  const submit = () => {
    setSlow(false)
    void compilePrompt(draft)
  }

  const previewSpec = candidate?.spec ?? null
  const previewStyle: ThemeVars = {
    '--font-scale': String(previewSpec?.theme.fontScale ?? 1),
    '--accent': previewSpec?.theme.accent ?? 'var(--accent)',
  }

  return (
    <section className="rounded-3xl bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">AI 造屏</p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            一句话，生成主题与四槽排布。模型只写慢层，留言仍由实时数据决定。
          </p>
        </div>
        <span className="shrink-0 text-[11px] text-[var(--muted)]">
          v{mode?.version ?? 1}
        </span>
      </div>

      <textarea
        aria-label="一句话造屏"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={120}
        rows={3}
        placeholder="例：把屏做成深夜模式，只留时间和一句晚安"
        className="mt-4 w-full resize-none rounded-2xl border border-[var(--bg)] bg-[var(--bg)] p-4 text-base leading-relaxed text-[var(--text)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => setDraft(example)}
            className="min-h-8 max-w-full truncate rounded-full bg-[var(--bg)] px-3 text-[11px] text-[var(--muted)]"
          >
            {example}
          </button>
        ))}
      </div>

      {!cloud ? (
        <p className="mt-3 text-[11px] text-[var(--warn)]">
          先创建云端空间，才能调用服务端 AI。
        </p>
      ) : null}

      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs text-[var(--muted)]">{draft.length}/120</span>
        <button
          type="button"
          onClick={submit}
          disabled={!draft.trim() || busy || !cloud}
          className="min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? (slow ? '模型仍在生成…' : '正在生成…') : '生成预览'}
        </button>
      </div>

      {error ? <p className="mt-3 text-xs text-[var(--danger)]">{error}</p> : null}
      {notice ? <p className="mt-3 text-xs text-[var(--muted)]">{notice}</p> : null}

      {previewSpec && candidate ? (
        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs tracking-[0.18em] text-[var(--muted)]">预览</p>
            <p className="truncate text-[11px] text-[var(--muted)]">{candidate.title}</p>
          </div>

          <div
            ref={previewRef}
            className="mt-2 w-full overflow-hidden rounded-2xl bg-[var(--bg)]"
            style={{ aspectRatio: '9 / 16' }}
          >
            <div
              data-theme={previewSpec.theme.mode}
              style={{
                ...previewStyle,
                width: '100vw',
                height: 'calc(100vw * 16 / 9)',
                transform: `scale(${scale})`,
              }}
              className="origin-top-left text-[var(--text)]"
            >
              <SlotLayout spec={previewSpec} space={space} />
            </div>
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={applyAiCandidate}
              className="min-h-11 flex-1 rounded-full bg-[var(--accent)] text-sm font-medium text-[var(--bg)]"
            >
              应用这块屏
            </button>
          </div>
          <p className="mt-2 text-[11px] text-[var(--muted)]">
            应用后控制端与屏端同步；有实时留言时 ticker 仍优先显示留言。
          </p>
        </div>
      ) : null}

      {mode ? (
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--bg)] pt-4">
          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            当前 v{mode.version} · {sourceLabel[mode.source]} · 历史 {mode.history.length} 版
          </p>
          <button
            type="button"
            onClick={undoMode}
            disabled={mode.history.length === 0}
            className="min-h-9 shrink-0 rounded-full border border-[var(--bg)] px-4 text-xs text-[var(--text)] disabled:opacity-40"
          >
            撤销
          </button>
        </div>
      ) : null}
    </section>
  )
}
