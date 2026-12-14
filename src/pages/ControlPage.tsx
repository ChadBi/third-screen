import { lazy, Suspense, useEffect, useState } from 'react'
import type { EventPriority, MessageEvent, Presence, RuleSet, Visibility } from '../core/model'
import { ME_ID } from '../data/seed'
import { useSpaceStore } from '../stores/spaceStore'
import { useDocStore } from '../stores/docStore'
import { AiPanel } from './AiPanel'
import { CloudPanel } from './CloudPanel'
import { TodayPanel } from './TodayPanel'
import { VotePanel } from './VotePanel'

const EditorPanel = lazy(() =>
  import('./EditorPanel').then((module) => ({ default: module.EditorPanel })),
)

const presenceOptions: Array<{ value: Presence; label: string; hint: string }> = [
  { value: 'here', label: '在', hint: '我回来了' },
  { value: 'away', label: '出门', hint: '晚点回' },
  { value: 'sleeping', label: '睡', hint: '别吵' },
]

const priorityOptions: Array<{ value: EventPriority; label: string }> = [
  { value: 'normal', label: '普通' },
  { value: 'urgent', label: '紧急' },
  { value: 'ambient', label: '氛围' },
]

const visibilityOptions: Array<{ value: Visibility; label: string; hint: string }> = [
  { value: 'space', label: '空间', hint: '所有人可见' },
  { value: 'present', label: '在场', hint: '有人才显示' },
  { value: 'private', label: '仅自己', hint: '不上屏' },
]

const etaOptions = [
  { minutes: 30, label: '30 分钟' },
  { minutes: 60, label: '1 小时' },
  { minutes: 120, label: '2 小时' },
]

const roleLabel = { owner: '空间主人', member: '成员', guest: '访客' } as const
const presenceLabel = { here: '在', away: '出门', sleeping: '睡' } as const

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
  const spec = useSpaceStore((state) => state.spec)
  const events = useSpaceStore((state) => state.events)
  const privateEvents = useSpaceStore((state) => state.privateEvents)
  const online = useSpaceStore((state) => state.online)
  const cloud = useSpaceStore((state) => state.cloud)
  const transportKind = useSpaceStore((state) => state.transportKind)
  const init = useSpaceStore((state) => state.init)
  const sendNote = useSpaceStore((state) => state.sendNote)
  const setPresence = useSpaceStore((state) => state.setPresence)
  const removeMember = useSpaceStore((state) => state.removeMember)
  const updateRules = useSpaceStore((state) => state.updateRules)
  const clearSpaceData = useSpaceStore((state) => state.clearSpaceData)
  const exportSpaceData = useSpaceStore((state) => state.exportSpaceData)
  const leaveCloud = useSpaceStore((state) => state.leaveCloud)
  const initDoc = useDocStore((state) => state.init)

  const [draft, setDraft] = useState('')
  const [priority, setPriority] = useState<EventPriority>('normal')
  const [visibility, setVisibility] = useState<Visibility>('space')
  const [wake, setWake] = useState(false)
  const [etaMinutes, setEtaMinutes] = useState(60)
  const [showAll, setShowAll] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [rulesEdit, setRulesEdit] = useState<{ base: RuleSet; draft: RuleSet } | null>(null)

  useEffect(() => {
    init()
  }, [init])

  useEffect(() => {
    if (space) initDoc(space.id, spec)
  }, [space, spec, initDoc])

  if (!space) {
    return <div className="h-[100dvh] w-full bg-[var(--bg)]" />
  }

  const rules = rulesEdit && rulesEdit.base === space.rules ? rulesEdit.draft : space.rules
  const setRules = (draft: RuleSet) => setRulesEdit({ base: space.rules, draft })

  const me = space.members.find((member) => member.id === ME_ID)
  const isOwner = me?.role === 'owner'
  const messages = [...events, ...privateEvents]
    .filter(isMessage)
    .sort((left, right) => right.createdAt - left.createdAt)
  const visibleMessages = showAll ? messages : messages.slice(0, 5)
  const hereCount = space.members.filter((member) => member.presence === 'here').length

  const submit = () => {
    if (!draft.trim()) return
    sendNote(draft, { priority, visibility, wake: priority === 'urgent' && wake })
    setDraft('')
    setWake(false)
  }

  const setAway = () => {
    setPresence(ME_ID, 'away', Date.now() + etaMinutes * 60_000)
  }

  const saveRules = () => {
    updateRules({
      ...rules,
      tickerIntervalMs: Math.min(120, Math.max(5, Math.round(rules.tickerIntervalMs / 1000))) * 1000,
      mainHoldMs: Math.min(300, Math.max(10, Math.round(rules.mainHoldMs / 1000))) * 1000,
    })
  }

  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-md px-5 pb-8 pt-6 md:max-w-5xl">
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

      <div className="mt-5 grid grid-cols-1 items-start gap-5 md:grid-cols-2">
        <CloudPanel />

        <TodayPanel />

        <AiPanel />

        <Suspense
          fallback={
            <section className="rounded-3xl bg-[var(--surface)] p-5 md:col-span-2">
              <p className="text-xs tracking-[0.18em] text-[var(--muted)]">屏幕编辑器</p>
              <p className="mt-2 text-[11px] text-[var(--muted)]">正在加载编辑器…</p>
            </section>
          }
        >
          <EditorPanel />
        </Suspense>

        <VotePanel />

      <section className="rounded-3xl bg-[var(--surface)] p-5">
        <p className="text-xs tracking-[0.18em] text-[var(--muted)]">我的状态</p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {presenceOptions.map((option) => {
            const selected = me?.presence === option.value

            return (
              <button
                key={option.value}
                type="button"
                onClick={() =>
                  option.value === 'away'
                    ? setAway()
                    : setPresence(ME_ID, option.value)
                }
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

        <div className="mt-3 flex items-center gap-2">
          <span className="text-[11px] text-[var(--muted)]">出门预计回</span>
          {etaOptions.map((option) => (
            <button
              key={option.minutes}
              type="button"
              onClick={() => {
                setEtaMinutes(option.minutes)
                setPresence(ME_ID, 'away', Date.now() + option.minutes * 60_000)
              }}
              className={`min-h-8 rounded-full px-3 text-[11px] ${
                etaMinutes === option.minutes
                  ? 'bg-[var(--accent)] text-[var(--bg)]'
                  : 'bg-[var(--bg)] text-[var(--muted)]'
              }`}
            >
              {option.label}
            </button>
          ))}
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

        <div className="mt-3 flex flex-wrap gap-2">
          {priorityOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                setPriority(option.value)
                if (option.value !== 'urgent') setWake(false)
              }}
              aria-pressed={priority === option.value}
              className={`min-h-8 rounded-full px-3 text-[11px] ${
                priority === option.value
                  ? 'bg-[var(--text)] text-[var(--bg)]'
                  : 'bg-[var(--bg)] text-[var(--muted)]'
              }`}
            >
              {option.label}
            </button>
          ))}
          <span className="mx-1 self-center text-[var(--muted)]">·</span>
          {visibilityOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setVisibility(option.value)}
              title={option.hint}
              aria-pressed={visibility === option.value}
              className={`min-h-8 rounded-full px-3 text-[11px] ${
                visibility === option.value
                  ? 'bg-[var(--accent)] text-[var(--bg)]'
                  : 'bg-[var(--bg)] text-[var(--muted)]'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {priority === 'urgent' ? (
          <label className="mt-3 flex min-h-9 items-center gap-2 text-xs text-[var(--muted)]">
            <input
              type="checkbox"
              checked={wake}
              onChange={(event) => setWake(event.target.checked)}
              className="size-4 accent-[var(--accent)]"
            />
            深夜也允许叫醒
          </label>
        ) : null}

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

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-xs tracking-[0.18em] text-[var(--muted)]">
            最近的留言 · {messages.length}
          </h2>
          {messages.length > 5 ? (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              className="text-xs text-[var(--muted)]"
            >
              {showAll ? '只看最近' : '查看全部'}
            </button>
          ) : null}
        </div>

        {messages.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">还没有留言，发第一条。</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {visibleMessages.map((message) => {
              const author = space.members.find((member) => member.id === message.authorId)

              return (
                <li key={message.id} className="rounded-2xl bg-[var(--surface)] px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs text-[var(--muted)]">
                      {message.authorId === ME_ID ? '我' : (author?.name ?? '已移除成员')}
                      {message.visibility === 'private' ? ' · 仅自己' : ''}
                      {message.visibility === 'present' ? ' · 仅在场' : ''}
                      {message.priority === 'urgent' ? ' · 紧急' : ''}
                      {message.payload.wake ? ' · 叫醒' : ''}
                    </span>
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

      <section>
        <h2 className="text-xs tracking-[0.18em] text-[var(--muted)]">成员</h2>
        <ul className="mt-3 space-y-2">
          {space.members.map((member) => (
            <li
              key={member.id}
              className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3"
            >
              <div>
                <p className="text-sm">{member.name}</p>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {roleLabel[member.role]} · {presenceLabel[member.presence]}
                </p>
              </div>

              {isOwner && member.role !== 'owner' ? (
                <button
                  type="button"
                  onClick={() => removeMember(member.id)}
                  className="min-h-8 rounded-full border border-[var(--bg)] px-3 text-[11px] text-[var(--danger)]"
                >
                  移除
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {isOwner ? (
        <section className="rounded-3xl bg-[var(--surface)] p-5">
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">空间规则</p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-[11px] text-[var(--muted)]">
              安静开始
              <input
                type="time"
                value={rules.quietStart}
                onChange={(event) => setRules({ ...rules, quietStart: event.target.value })}
                className="mt-1 min-h-10 w-full rounded-xl border border-[var(--bg)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <label className="text-[11px] text-[var(--muted)]">
              安静结束
              <input
                type="time"
                value={rules.quietEnd}
                onChange={(event) => setRules({ ...rules, quietEnd: event.target.value })}
                className="mt-1 min-h-10 w-full rounded-xl border border-[var(--bg)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <label className="text-[11px] text-[var(--muted)]">
              轮播间隔（秒）
              <input
                type="number"
                min={5}
                max={120}
                value={Math.round(rules.tickerIntervalMs / 1000)}
                onChange={(event) =>
                  setRules({ ...rules, tickerIntervalMs: Number(event.target.value) * 1000 })
                }
                className="mt-1 min-h-10 w-full rounded-xl border border-[var(--bg)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={saveRules}
            className="mt-3 min-h-10 w-full rounded-full bg-[var(--accent)] text-sm font-medium text-[var(--bg)]"
          >
            保存规则
          </button>
        </section>
      ) : null}

      {isOwner || cloud ? (
        <section className="rounded-3xl bg-[var(--surface)] p-5">
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">隐私与数据</p>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
            清空会删除所有人的留言、投票与屏历史，并回到"今天"；成员与规则保留。清空后不可恢复。
          </p>

          <button
            type="button"
            onClick={exportSpaceData}
            className="mt-3 min-h-10 w-full rounded-full border border-[var(--bg)] text-sm text-[var(--text)]"
          >
            导出空间数据（JSON）
          </button>

          {isOwner ? (
            confirmClear ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearSpaceData()
                    setConfirmClear(false)
                  }}
                  className="min-h-10 flex-1 rounded-full bg-[var(--danger)] text-sm font-medium text-[var(--bg)]"
                >
                  确认清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-10 flex-1 rounded-full border border-[var(--bg)] text-sm text-[var(--muted)]"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="mt-3 min-h-10 w-full rounded-full border border-[var(--danger)] text-sm text-[var(--danger)]"
              >
                清空空间数据
              </button>
            )
          ) : null}

          {cloud ? (
            <button
              type="button"
              onClick={leaveCloud}
              className="mt-2 min-h-10 w-full rounded-full border border-[var(--bg)] text-sm text-[var(--muted)]"
            >
              退出并清除本机状态
            </button>
          ) : null}
        </section>
      ) : null}

      </div>

      <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs leading-relaxed text-[var(--muted)]">
        <span>
          在旧手机上打开 <span className="text-[var(--text)]">/display</span> 并全屏，就是第三块屏。
        </span>
        <span>
          v{__APP_VERSION__} ·{' '}
          {transportKind === 'p2p' ? '局域网' : transportKind === 'cloud' ? '云端' : '单机'}
        </span>
      </footer>
    </main>
  )
}
