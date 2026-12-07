import { useEffect, useState } from 'react'
import type { MessageEvent, Presence } from '../core/model'
import { ME_ID } from '../data/seed'
import { useSpaceStore } from '../stores/spaceStore'
import { CloudPanel } from './CloudPanel'

const presenceOptions: Array<{ value: Presence; label: string; hint: string }> = [
  { value: 'here', label: '在', hint: '我回来了' },
  { value: 'away', label: '出门', hint: '晚点回' },
  { value: 'sleeping', label: '睡', hint: '别吵' },
]

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function isMessage(event: { type: string }): event is MessageEvent {
  return event.type === 'message'
}

export function ControlPage() {
  const space = useSpaceStore((state) => state.space)
  const events = useSpaceStore((state) => state.events)
  const online = useSpaceStore((state) => state.online)
  const init = useSpaceStore((state) => state.init)
  const sendNote = useSpaceStore((state) => state.sendNote)
  const setPresence = useSpaceStore((state) => state.setPresence)

  const [draft, setDraft] = useState('')

  useEffect(() => {
    init()
  }, [init])

  if (!space) {
    return <div className="h-[100dvh] w-full bg-[var(--bg)]" />
  }

  const me = space.members.find((member) => member.id === ME_ID)
  const messages = events.filter(isMessage).slice(0, 5)
  const hereCount = space.members.filter((member) => member.presence === 'here').length

  const submit = () => {
    if (!draft.trim()) return
    sendNote(draft)
    setDraft('')
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-5 px-5 pb-8 pt-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] tracking-[0.28em] text-[var(--muted)]">CONTROL</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">第三块屏</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {space.name} · {space.members.length} 人 · {hereCount} 人在
          </p>
        </div>

        <a
          href="/display"
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-2 rounded-full border border-[var(--surface)] px-4 text-xs text-[var(--muted)]"
        >
          <span
            className="size-1.5 rounded-full"
            style={{ background: online ? 'var(--success)' : 'var(--warn)' }}
            aria-hidden="true"
          />
          打开屏端
        </a>
      </header>

      <CloudPanel />

      <section className="rounded-3xl bg-[var(--surface)] p-5">
        <p className="text-xs tracking-[0.18em] text-[var(--muted)]">我的状态</p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {presenceOptions.map((option) => {
            const selected = me?.presence === option.value

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setPresence(ME_ID, option.value)}
                aria-pressed={selected}
                className={`flex min-h-14 flex-col items-center justify-center rounded-2xl text-sm transition-colors ${
                  selected
                    ? 'bg-[var(--accent)] text-[var(--bg)]'
                    : 'bg-[var(--bg)] text-[var(--text)]'
                }`}
              >
                <span className="font-medium">{option.label}</span>
                <span className="mt-0.5 text-[11px] opacity-70">{option.hint}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="rounded-3xl bg-[var(--surface)] p-5">
        <label htmlFor="note" className="text-xs tracking-[0.18em] text-[var(--muted)]">
          发到屏上
        </label>

        <textarea
          id="note"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={60}
          rows={3}
          placeholder="例：今晚谁最后一个走，记得关窗"
          className="mt-3 w-full resize-none rounded-2xl border border-[var(--bg)] bg-[var(--bg)] p-4 text-base leading-relaxed text-[var(--text)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
        />

        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-[var(--muted)]">{draft.length}/60</span>
          <button
            type="button"
            onClick={submit}
            disabled={!draft.trim()}
            className="min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            发到屏上
          </button>
        </div>
      </section>

      <section className="flex-1">
        <h2 className="text-xs tracking-[0.18em] text-[var(--muted)]">最近的留言</h2>

        {messages.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">还没有留言，发第一条。</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {messages.map((message) => {
              const author = space.members.find((member) => member.id === message.authorId)

              return (
                <li key={message.id} className="rounded-2xl bg-[var(--surface)] px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs text-[var(--muted)]">{author?.name ?? '室友'}</span>
                    <span className="text-[11px] text-[var(--muted)]">
                      {timeFormatter.format(message.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed">{message.payload.text}</p>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <footer className="text-xs leading-relaxed text-[var(--muted)]">
        在旧手机上打开 <span className="text-[var(--text)]">/display</span> 并全屏，就是第三块屏。
      </footer>
    </div>
  )
}
