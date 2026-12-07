import { TEMPLATES } from '../core/templates'
import { useSpaceStore } from '../stores/spaceStore'

export function TodayPanel() {
  const space = useSpaceStore((state) => state.space)
  const spec = useSpaceStore((state) => state.spec)
  const mode = useSpaceStore((state) => state.mode)
  const notice = useSpaceStore((state) => state.todayNotice)
  const applyTemplate = useSpaceStore((state) => state.applyTemplate)
  const cycleTheme = useSpaceStore((state) => state.cycleTheme)
  const cycleMainWidget = useSpaceStore((state) => state.cycleMainWidget)
  const cycleSentence = useSpaceStore((state) => state.cycleSentence)

  if (!space || !spec) return null

  const active = TEMPLATES.find((item) => item.theme.mode === spec.theme.mode)

  return (
    <section className="rounded-3xl bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">今天</p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            先选模板，再用三个按钮微调。切换模板不会动成员与规则。
          </p>
        </div>
        <span className="shrink-0 text-[11px] text-[var(--muted)]">v{mode?.version ?? 1}</span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {TEMPLATES.map((template) => {
          const selected = active?.id === template.id

          return (
            <button
              key={template.id}
              type="button"
              onClick={() => applyTemplate(template.id)}
              aria-pressed={selected}
              className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-center text-xs ${
                selected
                  ? 'bg-[var(--accent)] text-[var(--bg)]'
                  : 'bg-[var(--bg)] text-[var(--text)]'
              }`}
            >
              <span className="font-medium">{template.name}</span>
              <span className="text-[10px] leading-tight opacity-70">{template.description}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={cycleTheme}
          className="min-h-11 rounded-full border border-[var(--bg)] text-xs text-[var(--text)]"
        >
          换配色
        </button>
        <button
          type="button"
          onClick={cycleMainWidget}
          className="min-h-11 rounded-full border border-[var(--bg)] text-xs text-[var(--text)]"
        >
          换组件
        </button>
        <button
          type="button"
          onClick={cycleSentence}
          className="min-h-11 rounded-full border border-[var(--bg)] text-xs text-[var(--text)]"
        >
          换一句话
        </button>
      </div>

      {notice ? <p className="mt-3 text-xs text-[var(--muted)]">{notice}</p> : null}
    </section>
  )
}
