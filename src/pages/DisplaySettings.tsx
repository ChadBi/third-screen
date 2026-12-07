import { useState } from 'react'
import { describeOrientation } from '../core/device'
import { clearLogs, readLogs } from '../platform/logger'
import type { WakeLockState } from '../platform/wake-lock'
import { useDeviceStore } from '../stores/deviceStore'
import type { LowPowerPreference } from '../stores/deviceStore'

const preferences: Array<{ value: LowPowerPreference; label: string; hint: string }> = [
  { value: 'auto', label: '自动', hint: '按设备能力判断' },
  { value: 'on', label: '强制低配', hint: '关动效、停轮播' },
  { value: 'off', label: '关闭', hint: '保持完整体验' },
]

const wakeLockLabel: Record<WakeLockState, string> = {
  idle: '待激活',
  active: '已开启',
  unsupported: '不支持',
  denied: '被系统拒绝',
}

function yesNo(value: boolean): string {
  return value ? '支持' : '不支持'
}

export function DisplaySettings({
  wakeState,
  onClose,
}: {
  wakeState: WakeLockState
  onClose: () => void
}) {
  const capabilities = useDeviceStore((state) => state.capabilities)
  const battery = useDeviceStore((state) => state.battery)
  const preference = useDeviceStore((state) => state.preference)
  const lowPower = useDeviceStore((state) => state.lowPower)
  const reasons = useDeviceStore((state) => state.reasons)
  const networkLabel = useDeviceStore((state) => state.networkLabel)
  const setPreference = useDeviceStore((state) => state.setPreference)
  const [logs, setLogs] = useState(() => readLogs())

  const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

  const viewport = capabilities?.viewport
  const orientation = viewport ? describeOrientation(viewport.width, viewport.height) : null

  return (
    <div
      role="dialog"
      aria-label="屏端设置"
      aria-modal="true"
      className="absolute inset-0 z-20 flex items-end justify-center bg-black/60 p-4"
    >
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl bg-[var(--surface)] p-5 text-[var(--text)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] tracking-[0.28em] text-[var(--muted)]">DISPLAY</p>
            <h2 className="mt-1 text-xl font-medium">屏端设置</h2>
            <p className="mt-1 text-[11px] text-[var(--muted)]">v{__APP_VERSION__}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-full border border-[var(--bg)] px-4 text-xs text-[var(--muted)]"
          >
            关闭
          </button>
        </div>

        <p className="mt-4 text-xs tracking-[0.18em] text-[var(--muted)]">低配模式</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {preferences.map((option) => {
            const selected = preference === option.value
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setPreference(option.value)}
                aria-pressed={selected}
                className={`flex min-h-14 flex-col items-center justify-center rounded-2xl px-2 text-sm ${
                  selected
                    ? 'bg-[var(--accent)] text-[var(--bg)]'
                    : 'bg-[var(--bg)] text-[var(--text)]'
                }`}
              >
                <span className="font-medium">{option.label}</span>
                <span className="mt-0.5 text-[10px] opacity-70">{option.hint}</span>
              </button>
            )
          })}
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
          {lowPower
            ? `当前：低配运行${reasons.length > 0 ? ` · ${reasons.join('、')}` : ''}`
            : '当前：完整模式'}
        </p>

        <p className="mt-4 text-xs tracking-[0.18em] text-[var(--muted)]">本机能力</p>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">分辨率</dt>
            <dd>{viewport ? `${viewport.width}×${viewport.height}` : '探测中'}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">方向</dt>
            <dd>{orientation === 'landscape' ? '横屏' : orientation ? '竖屏' : '探测中'}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">网络</dt>
            <dd>{networkLabel}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">内存</dt>
            <dd>{capabilities?.deviceMemoryGb ? `${capabilities.deviceMemoryGb}GB` : '未知'}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">CPU</dt>
            <dd>{capabilities?.hardwareConcurrency ? `${capabilities.hardwareConcurrency} 核` : '未知'}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">电量</dt>
            <dd>
              {battery ? `${Math.round(battery.level * 100)}%${battery.charging ? ' · 充电' : ''}` : '未知'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">常亮</dt>
            <dd>{wakeLockLabel[wakeState]}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
            <dt className="text-[var(--muted)]">离线缓存</dt>
            <dd>{yesNo(capabilities?.serviceWorker ?? false)}</dd>
          </div>
        </dl>

        {wakeState === 'unsupported' || wakeState === 'denied' ? (
          <p className="mt-3 rounded-2xl bg-[var(--bg)] p-3 text-[11px] leading-relaxed text-[var(--warn)]">
            这台设备无法保持常亮。建议安装 Fully Kiosk Browser，开启全屏、常亮与开机自启。
          </p>
        ) : null}

        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">最近异常 · {logs.length}</p>
          {logs.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                clearLogs()
                setLogs([])
              }}
              className="text-[11px] text-[var(--muted)]"
            >
              清除记录
            </button>
          ) : null}
        </div>

        {logs.length === 0 ? (
          <p className="mt-2 text-[11px] text-[var(--muted)]">暂无异常记录。</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {logs.slice(0, 3).map((log) => (
              <li key={log.id} className="rounded-xl bg-[var(--bg)] px-3 py-2 text-[11px]">
                <div className="flex items-baseline justify-between gap-2 text-[var(--muted)]">
                  <span>{log.scope}</span>
                  <span>{timeFormatter.format(log.at)}</span>
                </div>
                <p className="mt-0.5 break-words text-[var(--text)]">{log.message}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
