import { useId, useState } from 'react'
import { normalizeApiBase, probeMessage } from '../core/api-base'
import { useDisplayStore } from '../stores/displayStore'
import { useSpaceStore } from '../stores/spaceStore'
import { defaultApiBaseLabel, probeApiBase, readApiBaseOverride } from '../transport/api-base'

type Feedback = { tone: 'ok' | 'error'; text: string }

/**
 * 「高级：服务器地址」入口：加入空间与屏端设置共用。
 * 保存前先探测 /health，非法或不可达一律不落盘；地址只存本机（D086）。
 */
export function ServerAddressPanel() {
  const apiBase = useSpaceStore((state) => state.apiBase)
  const notice = useSpaceStore((state) => state.apiBaseNotice)
  const apiBaseLink = useSpaceStore((state) => state.apiBaseLink)
  const commitApiBase = useSpaceStore((state) => state.commitApiBase)

  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(() => readApiBaseOverride() ?? '')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const inputId = useId()

  const rejoin = apiBaseLink === 'invalid' || apiBaseLink === 'missing'

  const commit = async (base: string | null) => {
    await commitApiBase(base)
    // 屏端设置里会展示链路状态：换完地址顺手核对一次当前令牌。
    const display = useDisplayStore.getState()
    if (display.session) void display.probe()
  }

  const save = async () => {
    if (busy) return

    const raw = draft.trim()
    if (!raw) {
      setBusy(true)
      setFeedback(null)
      await commit(null)
      setBusy(false)
      setFeedback({ tone: 'ok', text: '已恢复默认服务器地址' })
      return
    }

    const checked = normalizeApiBase(raw)
    if (!checked.ok) {
      setFeedback({ tone: 'error', text: checked.message })
      return
    }

    setBusy(true)
    setFeedback({ tone: 'ok', text: '正在探测 /health…' })

    const probe = await probeApiBase(checked.base)
    if (probe.kind !== 'ok') {
      setBusy(false)
      setFeedback({ tone: 'error', text: `${probeMessage(probe)}；地址未保存` })
      return
    }

    setDraft(checked.base)
    await commit(checked.base)
    setBusy(false)
    setFeedback({ tone: 'ok', text: probeMessage(probe) })
  }

  const restoreDefault = async () => {
    if (busy) return
    setDraft('')
    setBusy(true)
    setFeedback(null)
    await commit(null)
    setBusy(false)
    setFeedback({ tone: 'ok', text: '已恢复默认服务器地址' })
  }

  return (
    <div className="mt-3 rounded-2xl bg-[var(--bg)] px-3 py-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-9 w-full items-center justify-between gap-2 text-left"
      >
        <span className="text-[11px] leading-relaxed text-[var(--muted)]">高级：服务器地址</span>
        <span className="text-[11px] text-[var(--muted)]">{open ? '收起' : '设置'}</span>
      </button>

      {open ? (
        <div className="mt-1">
          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            当前：<span className="break-all text-[var(--text)]">{apiBase || '与页面同源'}</span>
          </p>

          <label htmlFor={inputId} className="mt-2 block text-[11px] text-[var(--muted)]">
            服务器地址
          </label>
          <input
            id={inputId}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://your-worker.workers.dev"
            aria-label="服务器地址"
            className="mt-1 min-h-10 w-full rounded-xl border border-[var(--surface-2)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
          />
          <p className="mt-1 text-[10px] leading-relaxed text-[var(--muted)]">
            只接受 HTTPS；保存前会请求 /health 确认可达与版本。留空恢复默认（
            {defaultApiBaseLabel()}）。
          </p>

          {feedback ? (
            <p
              role={feedback.tone === 'error' ? 'alert' : 'status'}
              className="mt-2 text-[11px] leading-relaxed"
              style={{ color: feedback.tone === 'error' ? 'var(--danger)' : 'var(--muted)' }}
            >
              {feedback.text}
            </p>
          ) : null}

          {notice ? (
            <p
              role="status"
              className="mt-2 rounded-xl bg-[var(--surface)] px-3 py-2 text-[11px] leading-relaxed"
              style={{ color: rejoin ? 'var(--warn)' : 'var(--muted)' }}
            >
              {notice}
            </p>
          ) : null}

          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy}
              className="min-h-9 flex-1 rounded-full bg-[var(--accent)] px-4 text-[11px] font-medium text-[var(--bg)] disabled:opacity-40"
            >
              {busy ? '检测中…' : '保存并检测'}
            </button>
            <button
              type="button"
              onClick={() => void restoreDefault()}
              disabled={busy}
              className="min-h-9 flex-1 rounded-full border border-[var(--surface-2)] px-4 text-[11px] text-[var(--muted)] disabled:opacity-40"
            >
              恢复默认
            </button>
          </div>

          <p className="mt-1 text-[10px] leading-relaxed text-[var(--muted)]">
            地址只存这台设备：不进屏幕内容、不同步、不导出，也不会改动手里的配对码与令牌。
          </p>
        </div>
      ) : null}
    </div>
  )
}
