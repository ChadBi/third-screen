import { useEffect, useRef, useState } from 'react'
import { SCENE_TEMPLATES } from '../core/dsl/scenes'
import { DisplayShell } from '../renderer/DisplayShell'
import { useSpaceStore } from '../stores/spaceStore'

const EXAMPLES = [
  '做一个大时钟，显示日期和星期',
  '玄关放一块家庭信息板，写一句欢迎回家',
  '把今天要做的事放上去，做成待办清单',
  '显示这个月的日历，今天高亮',
]

interface TemplateButtonsProps {
  onApply: (id: string) => void
  compact?: boolean
}

function TemplateButtons({ onApply, compact = false }: TemplateButtonsProps) {
  return (
    <div className={compact ? 'mt-2 flex flex-wrap gap-2' : 'mt-3 grid grid-cols-2 gap-2'}>
      {SCENE_TEMPLATES.map((template) => (
        <button
          key={template.id}
          type="button"
          onClick={() => onApply(template.id)}
          className={
            compact
              ? 'min-h-9 rounded-full bg-[var(--bg)] px-3 text-[11px] text-[var(--text)]'
              : 'min-h-14 rounded-2xl bg-[var(--bg)] px-3 py-2 text-left'
          }
        >
          <span className="block text-xs font-medium text-[var(--text)]">{template.name}</span>
          {!compact ? (
            <span className="mt-1 block text-[11px] leading-relaxed text-[var(--muted)]">
              {template.description}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

export function AiPanel() {
  const space = useSpaceStore((state) => state.space)
  const cloud = useSpaceStore((state) => state.cloud)
  const busy = useSpaceStore((state) => state.aiBusy)
  const error = useSpaceStore((state) => state.aiError)
  const issues = useSpaceStore((state) => state.aiIssues)
  const notice = useSpaceStore((state) => state.aiNotice)
  const candidate = useSpaceStore((state) => state.aiCandidate)
  const compilePrompt = useSpaceStore((state) => state.compilePrompt)
  const applyAiCandidate = useSpaceStore((state) => state.applyAiCandidate)
  const applySceneTemplate = useSpaceStore((state) => state.applySceneTemplate)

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

  const previewDoc = candidate?.doc ?? null

  return (
    <section className="rounded-3xl bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">AI 造屏</p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            一句话生成 DSL v2 屏：先预览，确认后才上屏；失败保留上一版。
          </p>
        </div>
      </div>

      <textarea
        aria-label="一句话造屏"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={120}
        rows={3}
        placeholder="例：做一个大时钟，显示日期和星期"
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
          先创建云端空间，才能调用服务端 AI；离线仍可直接套用模板。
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

      {error ? (
        <div className="mt-3 rounded-2xl bg-[var(--bg)] p-3">
          <p className="text-xs leading-relaxed text-[var(--danger)]">{error}</p>
          {issues.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {issues.slice(0, 5).map((issue) => (
                <li key={issue} className="text-[11px] leading-relaxed text-[var(--muted)]">
                  {issue}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-3 text-[11px] text-[var(--muted)]">
            可以直接套用模板继续，也可以不依赖 AI 手动编辑。
          </p>
          <TemplateButtons compact onApply={applySceneTemplate} />
        </div>
      ) : null}
      {notice ? <p className="mt-3 text-xs text-[var(--muted)]">{notice}</p> : null}

      {previewDoc && candidate ? (
        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs tracking-[0.18em] text-[var(--muted)]">预览（尚未应用）</p>
            <p className="truncate text-[11px] text-[var(--muted)]">{candidate.title}</p>
          </div>

          <div
            ref={previewRef}
            className="mt-2 w-full overflow-hidden rounded-2xl bg-[var(--bg)]"
            style={{ aspectRatio: '9 / 16' }}
          >
            <div
              style={{
                width: '100vw',
                height: 'calc(100vw * 16 / 9)',
                transform: `scale(${scale})`,
              }}
              className="origin-top-left text-[var(--text)]"
            >
              <DisplayShell
                doc={previewDoc}
                perfTier="high"
                showPresent={space.members.some((member) => member.presence === 'here')}
              />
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

      <div className="mt-5 border-t border-[var(--bg)] pt-4">
        <p className="text-xs tracking-[0.18em] text-[var(--muted)]">场景模板</p>
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
          一键套用后再改；模板与 AI 走同一套校验和编译，不会预置照片、待办或正文。
        </p>
        <TemplateButtons onApply={applySceneTemplate} />
      </div>
    </section>
  )
}
