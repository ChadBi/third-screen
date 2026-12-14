import { useEffect, useRef } from 'react'
import {
  JOIN_CODE_LENGTH,
  failureMessage,
  isCodeComplete,
  suggestsNewCode,
} from '../core/display/join'
import { useDisplayStore } from '../stores/displayStore'
import { ServerAddressPanel } from './ServerAddressPanel'

/**
 * 加入 / 切换空间共用的表单。
 * 配对码只收数字，提交失败给可执行文案与重试，不把用户困在空屏上。
 */
function JoinForm() {
  const join = useDisplayStore((state) => state.join)
  const setCode = useDisplayStore((state) => state.setCode)
  const submit = useDisplayStore((state) => state.submit)
  const retry = useDisplayStore((state) => state.retry)

  const inputRef = useRef<HTMLInputElement>(null)
  const submitting = join.phase === 'submitting'
  const failure = join.phase === 'failed' ? join.failure : null

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  return (
    <div>
      <label
        htmlFor="display-join-code"
        className="text-[11px] tracking-[0.18em] text-[var(--muted)]"
      >
        6 位配对码
      </label>
      <input
        id="display-join-code"
        ref={inputRef}
        value={join.code}
        onChange={(event) => setCode(event.target.value)}
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        maxLength={JOIN_CODE_LENGTH}
        disabled={submitting}
        aria-label="配对码"
        aria-invalid={failure ? true : undefined}
        placeholder="例如 384 512"
        className="mt-2 min-h-14 w-full rounded-2xl border border-[var(--bg)] bg-[var(--bg)] px-4 text-center text-2xl tracking-[0.4em] text-[var(--text)] outline-none placeholder:text-base placeholder:tracking-normal placeholder:text-[var(--muted)] focus:border-[var(--accent)] disabled:opacity-60"
      />
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
        在控制端「云端空间」里能看到这 6 位数字，10 分钟内有效。
      </p>

      {failure ? (
        <div
          role="alert"
          className="mt-3 rounded-2xl bg-[var(--bg)] px-3 py-2 text-[11px] leading-relaxed text-[var(--warn)]"
        >
          <p>{failureMessage(failure)}</p>
          {suggestsNewCode(failure) ? (
            <p className="mt-1 text-[var(--muted)]">
              在控制端点「换一个配对码」后，删掉旧码重新输入。
            </p>
          ) : null}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void retry()}
              className="min-h-9 flex-1 rounded-full bg-[var(--accent)] px-4 text-[11px] font-medium text-[var(--bg)]"
            >
              重试
            </button>
            <button
              type="button"
              onClick={() => setCode('')}
              className="min-h-9 flex-1 rounded-full border border-[var(--surface)] px-4 text-[11px] text-[var(--muted)]"
            >
              重新输入
            </button>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void submit()}
        disabled={submitting || !isCodeComplete(join.code)}
        className="mt-4 min-h-12 w-full rounded-full bg-[var(--accent)] px-5 text-sm font-medium text-[var(--bg)] disabled:opacity-40"
      >
        {submitting ? '正在加入空间…' : '加入空间'}
      </button>

      <ServerAddressPanel />
    </div>
  )
}

/** App 首次打开：先决定这台旧手机是单机还是某个空间的屏。 */
export function DisplayWelcome() {
  const lostSession = useDisplayStore((state) => state.lostSession)
  const chooseSingle = useDisplayStore((state) => state.chooseSingle)
  const beginJoin = useDisplayStore((state) => state.beginJoin)

  return (
    <main className="mx-auto flex h-[100dvh] w-full max-w-md flex-col justify-center px-6 pb-10 text-[var(--text)]">
      <p className="text-[11px] tracking-[0.28em] text-[var(--muted)]">DISPLAY</p>
      <h1 className="mt-2 text-2xl font-medium tracking-tight">第三块屏</h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">这台旧手机要做什么？</p>

      {lostSession ? (
        <p
          role="status"
          className="mt-4 rounded-2xl bg-[var(--surface)] px-4 py-3 text-[11px] leading-relaxed text-[var(--warn)]"
        >
          本机保存的空间连接已失效，请用控制端的新配对码重新加入；也可以先用单机模式显示。
        </p>
      ) : null}

      <div className="mt-6 space-y-3">
        <button
          type="button"
          onClick={beginJoin}
          className="w-full rounded-3xl bg-[var(--accent)] px-5 py-5 text-left text-[var(--bg)]"
        >
          <span className="block text-base font-medium">加入空间</span>
          <span className="mt-1 block text-[11px] leading-relaxed opacity-80">
            输入控制端显示的 6 位配对码，之后由控制端远程改屏
          </span>
        </button>

        <button
          type="button"
          onClick={chooseSingle}
          className="w-full rounded-3xl bg-[var(--surface)] px-5 py-5 text-left text-[var(--text)]"
        >
          <span className="block text-base font-medium">单机模式</span>
          <span className="mt-1 block text-[11px] leading-relaxed text-[var(--muted)]">
            只显示本机内容，不需要网络；之后可在屏端设置里加入空间
          </span>
        </button>
      </div>

      <p className="mt-6 text-[10px] leading-relaxed text-[var(--muted)]">
        v{__APP_VERSION__} · 不支持 iOS；配对码只用于加入空间，不会上传照片、记事本与语音。
      </p>
    </main>
  )
}

/** 全屏加入流程：App 首次加入与 Web 地址栏带码时共用。 */
export function DisplayJoinScreen() {
  const native = useDisplayStore((state) => state.native)
  const phase = useDisplayStore((state) => state.join.phase)
  const backToWelcome = useDisplayStore((state) => state.backToWelcome)
  const chooseSingle = useDisplayStore((state) => state.chooseSingle)

  const canGoBack = native && phase !== 'submitting'

  return (
    <main className="mx-auto flex h-[100dvh] w-full max-w-md flex-col justify-center px-6 pb-10 text-[var(--text)]">
      <div className="flex items-center justify-between">
        <p className="text-[11px] tracking-[0.28em] text-[var(--muted)]">JOIN</p>
        {canGoBack ? (
          <button
            type="button"
            onClick={backToWelcome}
            className="min-h-9 rounded-full border border-[var(--surface)] px-3 text-[11px] text-[var(--muted)]"
          >
            返回
          </button>
        ) : null}
      </div>

      <h1 className="mt-2 text-xl font-medium">加入空间</h1>
      <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
        加入后这块屏会跟着控制端变化；断网时保留最后一帧。
      </p>

      <div className="mt-5">
        <JoinForm />
      </div>

      {phase !== 'submitting' ? (
        <button
          type="button"
          onClick={chooseSingle}
          className="mt-4 min-h-10 text-[11px] text-[var(--muted)]"
        >
          改用单机模式
        </button>
      ) : null}
    </main>
  )
}

/** 屏端设置里的「加入 / 切换空间」：盖在正在显示的屏上，不打断最后一帧。 */
export function DisplayJoinSheet({ onClose }: { onClose: () => void }) {
  const session = useDisplayStore((state) => state.session)
  const phase = useDisplayStore((state) => state.join.phase)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={session ? '切换空间' : '加入空间'}
      className="absolute inset-0 z-40 flex items-end justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-5 text-[var(--text)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-[0.28em] text-[var(--muted)]">SPACE</p>
            <h2 className="mt-1 text-lg font-medium">{session ? '切换空间' : '加入空间'}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={phase === 'submitting'}
            className="min-h-9 rounded-full border border-[var(--bg)] px-4 text-xs text-[var(--muted)] disabled:opacity-40"
          >
            关闭
          </button>
        </div>

        {session ? (
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
            当前空间 {session.spaceId.slice(0, 8)}；加入新空间会替换本机令牌，旧空间不再推到这块屏。
          </p>
        ) : null}

        <div className="mt-4">
          <JoinForm />
        </div>
      </div>
    </div>
  )
}
