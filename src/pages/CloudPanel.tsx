import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useSpaceStore } from '../stores/spaceStore'
import { ServerAddressPanel } from './ServerAddressPanel'

const statusLabel = {
  online: '已连接',
  connecting: '连接中',
  degraded: '不稳定',
  offline: '已断开',
} as const

export function CloudPanel() {
  const space = useSpaceStore((state) => state.space)
  const cloud = useSpaceStore((state) => state.cloud)
  const pairing = useSpaceStore((state) => state.pairing)
  const busy = useSpaceStore((state) => state.cloudBusy)
  const error = useSpaceStore((state) => state.cloudError)
  const status = useSpaceStore((state) => state.status)
  const createCloudSpace = useSpaceStore((state) => state.createCloudSpace)
  const joinCloudSpace = useSpaceStore((state) => state.joinCloudSpace)
  const refreshPairingCode = useSpaceStore((state) => state.refreshPairingCode)
  const leaveCloud = useSpaceStore((state) => state.leaveCloud)

  const [joinCode, setJoinCode] = useState('')
  const [copied, setCopied] = useState(false)
  const requested = useRef(false)

  useEffect(() => {
    if (!cloud || pairing || requested.current) return
    requested.current = true
    void refreshPairingCode()
  }, [cloud, pairing, refreshPairingCode])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const displayUrl = cloud
    ? `${window.location.origin}/display?space=${encodeURIComponent(cloud.spaceId)}&token=${encodeURIComponent(cloud.token)}`
    : ''

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(displayUrl)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className="rounded-3xl bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">云端空间</p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            {cloud ? '不同网络的设备也能连到同一块屏。' : '两台设备不在同一网络时，用配对码加入。'}
          </p>
        </div>

        {cloud ? (
          <span className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <span
              className="size-1.5 rounded-full"
              style={{ background: status === 'online' ? 'var(--success)' : 'var(--warn)' }}
              aria-hidden="true"
            />
            {statusLabel[status]}
          </span>
        ) : null}
      </div>

      {cloud ? (
        <div className="mt-4">
          <div className="rounded-2xl bg-[var(--bg)] px-4 py-5 text-center">
            <p className="text-[11px] tracking-[0.18em] text-[var(--muted)]">配对码</p>
            <p className="mt-2 text-3xl font-medium tracking-[0.35em] text-[var(--text)]">
              {pairing?.code ?? (busy ? '······' : '------')}
            </p>
            <p className="mt-2 text-[11px] text-[var(--muted)]">10 分钟内有效，换码后旧码立即失效</p>
          </div>

          {displayUrl ? (
            <div className="mt-4 flex justify-center rounded-2xl bg-white p-3">
              <QRCodeSVG
                value={displayUrl}
                size={144}
                level="M"
                marginSize={1}
                title="用旧手机扫码打开屏端"
              />
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={copyLink}
              className="min-h-11 rounded-full border border-[var(--bg)] px-4 text-xs text-[var(--text)]"
            >
              {copied ? '已复制' : '复制屏端链接'}
            </button>
            <button
              type="button"
              onClick={() => void refreshPairingCode()}
              disabled={busy}
              className="min-h-11 rounded-full border border-[var(--bg)] px-4 text-xs text-[var(--text)] disabled:opacity-40"
            >
              换一个配对码
            </button>
          </div>

          <button
            type="button"
            onClick={leaveCloud}
            className="mt-3 min-h-9 w-full text-xs text-[var(--muted)]"
          >
            退出云端，回到单机演示
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => void createCloudSpace(space?.name ?? '共享空间')}
            disabled={busy}
            className="min-h-11 w-full rounded-full bg-[var(--accent)] px-5 text-sm font-medium text-[var(--bg)] disabled:opacity-40"
          >
            {busy ? '正在创建…' : '创建云端空间'}
          </button>

          <div className="mt-4 flex items-center gap-2">
            <input
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="配对码"
              placeholder="6 位配对码"
              className="min-h-11 min-w-0 flex-1 rounded-full border border-[var(--bg)] bg-[var(--bg)] px-4 text-center text-base tracking-[0.3em] outline-none placeholder:tracking-normal placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={() => void joinCloudSpace(joinCode)}
              disabled={busy || joinCode.length !== 6}
              className="min-h-11 shrink-0 rounded-full border border-[var(--bg)] px-5 text-sm text-[var(--text)] disabled:opacity-40"
            >
              加入
            </button>
          </div>
        </div>
      )}

      <ServerAddressPanel />

      {error ? <p className="mt-3 text-xs text-[var(--danger)]">{error}</p> : null}
    </section>
  )
}
