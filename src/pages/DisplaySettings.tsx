import { useState } from 'react'
import { describeOrientation, describePerfTier } from '../core/device'
import { describeNightWindow, NIGHT_DIM_MAX, NIGHT_WAKE_MS } from '../core/night'
import type { NightMode } from '../core/night'
import { formatBytes } from '../core/photoTransfer'
import { useSharedPhotos } from '../data/client/sharedPhotos'
import { clearLogs, readLogs } from '../platform/logger'
import type { WakeLockState } from '../platform/wake-lock'
import { useDeviceStore } from '../stores/deviceStore'
import type { PerfPreference } from '../stores/deviceStore'
import { useDisplayStore } from '../stores/displayStore'
import { useNightStore } from '../stores/nightStore'
import { useShellStore } from '../stores/shellStore'
import { useSpaceStore } from '../stores/spaceStore'
import type { NativeShellState } from '../platform/native'

const preferences: Array<{ value: PerfPreference; label: string; hint: string }> = [
  { value: 'auto', label: '自动', hint: '按设备能力判断' },
  { value: 'high', label: '高端', hint: '完整动效与轮播' },
  { value: 'mid', label: '中端', hint: '轮播降频、减动效' },
  { value: 'low', label: '强制低配', hint: '关动效、停轮播' },
]

const nightModes: Array<{ value: NightMode; label: string; hint: string }> = [
  { value: 'dim', label: '仅压暗', hint: '原画面变暗' },
  { value: 'dim-clock', label: '压暗并显示时钟', hint: '中间留一个极简时间' },
]

const wakeLockLabel: Record<WakeLockState, string> = {
  idle: '待激活',
  active: '已开启',
  unsupported: '不支持',
  denied: '被系统拒绝',
}

const transportLabel = {
  online: '已连接',
  connecting: '连接中',
  degraded: '连接不稳定',
  offline: '已断开',
} as const

function yesNo(value: boolean): string {
  return value ? '支持' : '不支持'
}

/** 屏幕固定的真实状态用一句人话说明，不把"调用了"当成"生效了"。 */
function kioskHint(shell: NativeShellState): string {
  if (shell.kiosk === 'locked') return '已锁定（专用设备模式）'
  if (shell.kiosk === 'pinned') return '已固定在当前应用，长按返回可退出'
  return shell.deviceOwner
    ? '系统未允许，可再试一次'
    : '普通应用需系统确认；长期挂机建议用专用设备模式'
}

function SettingToggle({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[var(--bg)] px-3 py-2 text-left disabled:opacity-50"
    >
      <span className="min-w-0">
        <span className="block text-sm">{label}</span>
        <span className="mt-0.5 block text-[10px] leading-relaxed text-[var(--muted)]">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={`flex h-6 w-10 shrink-0 items-center rounded-full px-0.5 ${
          checked ? 'bg-[var(--accent)]' : 'bg-[var(--surface-2)]'
        }`}
      >
        <span
          className={`size-5 rounded-full transition-transform ${
            checked ? 'translate-x-4 bg-[var(--accent-contrast)]' : 'bg-[var(--muted)]'
          }`}
        />
      </span>
    </button>
  )
}

export function DisplaySettings({
  wakeState,
  onJoin,
  onClose,
}: {
  wakeState: WakeLockState
  onJoin: () => void
  onClose: () => void
}) {
  const session = useDisplayStore((state) => state.session)
  const link = useDisplayStore((state) => state.link)
  const leave = useDisplayStore((state) => state.leave)
  const space = useSpaceStore((state) => state.space)
  const apiBase = useSpaceStore((state) => state.apiBase)
  const transportStatus = useSpaceStore((state) => state.status)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const capabilities = useDeviceStore((state) => state.capabilities)
  const battery = useDeviceStore((state) => state.battery)
  const preference = useDeviceStore((state) => state.preference)
  const tier = useDeviceStore((state) => state.tier)
  const reasons = useDeviceStore((state) => state.reasons)
  const networkLabel = useDeviceStore((state) => state.networkLabel)
  const setPreference = useDeviceStore((state) => state.setPreference)
  const native = useShellStore((state) => state.native)
  const shell = useShellStore((state) => state.state)
  const busy = useShellStore((state) => state.busy)
  const notice = useShellStore((state) => state.notice)
  const toggle = useShellStore((state) => state.toggle)
  const openBootSettings = useShellStore((state) => state.openBootSettings)
  const night = useNightStore((state) => state.settings)
  const updateNight = useNightStore((state) => state.update)
  const [logs, setLogs] = useState(() => readLogs())
  const { photos: sharedPhotos, remove: removeSharedPhoto } = useSharedPhotos()

  const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

  const viewport = capabilities?.viewport
  const orientation = viewport ? describeOrientation(viewport.width, viewport.height) : null

  const connectionLabel =
    link === 'invalid' || link === 'missing'
      ? '需重新加入'
      : link === 'checking'
        ? '核对中'
        : transportLabel[transportStatus]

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

        <p className="mt-4 text-xs tracking-[0.18em] text-[var(--muted)]">空间连接</p>
        {session ? (
          <>
            <dl className="mt-2 space-y-1 rounded-2xl bg-[var(--bg)] px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--muted)]">模式</dt>
                <dd>已加入空间</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--muted)]">空间</dt>
                <dd className="truncate">
                  {space?.name ?? '共享空间'} · {session.spaceId.slice(0, 8)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--muted)]">连接</dt>
                <dd className={link === 'invalid' || link === 'missing' ? 'text-[var(--danger)]' : ''}>
                  {connectionLabel}
                </dd>
              </div>
            </dl>

            {link === 'invalid' || link === 'missing' ? (
              <p className="mt-2 rounded-2xl bg-[var(--bg)] p-3 text-[11px] leading-relaxed text-[var(--warn)]">
                {link === 'missing'
                  ? '这个空间已不存在。请让控制端重新创建空间，再用新的 6 位配对码加入。'
                  : '空间不存在或令牌已失效。请让控制端确认空间还在，并用新的配对码重新加入；屏会保留最后一帧。'}
              </p>
            ) : null}

            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onJoin}
                className="min-h-11 rounded-full border border-[var(--bg)] text-xs text-[var(--text)]"
              >
                切换空间
              </button>
              <button
                type="button"
                onClick={() => (confirmLeave ? leave() : setConfirmLeave(true))}
                className="min-h-11 rounded-full border border-[var(--danger)] text-xs text-[var(--danger)]"
              >
                {confirmLeave ? '确认退出' : '退出空间'}
              </button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-[var(--muted)]">
              退出后回到单机模式，本机照片与记事本不会删除；重新加入需要新的配对码。
            </p>
          </>
        ) : (
          <>
            <p className="mt-2 rounded-2xl bg-[var(--bg)] px-3 py-2 text-[11px] leading-relaxed text-[var(--muted)]">
              单机模式：只显示本机内容，不需要网络。加入空间后可由控制端远程改屏。
            </p>
            <button
              type="button"
              onClick={onJoin}
              className="mt-2 min-h-11 w-full rounded-full bg-[var(--accent)] text-sm font-medium text-[var(--bg)]"
            >
              加入空间
            </button>
          </>
        )}

        <div className="mt-3 rounded-2xl bg-[var(--bg)] px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm">服务器地址</span>
            <span className="text-[12px] text-[var(--muted)]">只读</span>
          </div>
          <p className="mt-1 break-all text-[12px] text-[var(--text)]">{apiBase || '与页面同源'}</p>
          <p className="mt-1 text-[12px] leading-relaxed text-[var(--muted)]">
            在控制端「设置 → 服务器地址」修改；屏端只读。
          </p>
        </div>

        <p className="mt-4 text-xs tracking-[0.18em] text-[var(--muted)]">性能档位</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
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
          {`当前：${describePerfTier(tier)}模式${reasons.length > 0 ? ` · ${reasons.join('、')}` : ''}`}
        </p>

        <p className="mt-4 text-xs tracking-[0.18em] text-[var(--muted)]">夜间守护</p>
        <div className="mt-2 space-y-2">
          <SettingToggle
            label="夜间守护"
            hint={`到点自动压暗，触摸回到正常亮度，${NIGHT_WAKE_MS / 1000} 秒无操作再压暗`}
            checked={night.enabled}
            onChange={(on) => updateNight({ enabled: on })}
          />

          <div className="rounded-2xl bg-[var(--bg)] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm">生效时段</span>
              <span className="flex items-center gap-1">
                <input
                  type="time"
                  aria-label="夜间开始时间"
                  value={night.start}
                  onChange={(event) => updateNight({ start: event.target.value })}
                  className="min-h-8 rounded-xl bg-[var(--surface-2)] px-2 text-sm"
                />
                <span className="text-[var(--muted)]">–</span>
                <input
                  type="time"
                  aria-label="夜间结束时间"
                  value={night.end}
                  onChange={(event) => updateNight({ end: event.target.value })}
                  className="min-h-8 rounded-xl bg-[var(--surface-2)] px-2 text-sm"
                />
              </span>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-[var(--muted)]">
              {`${describeNightWindow(night)} · 支持跨零点`}
            </p>
          </div>

          <div className="rounded-2xl bg-[var(--bg)] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="night-dim" className="text-sm">
                暗度
              </label>
              <span className="text-sm text-[var(--muted)]">{`${night.dim}%`}</span>
            </div>
            <input
              id="night-dim"
              type="range"
              min={0}
              max={NIGHT_DIM_MAX}
              step={5}
              value={night.dim}
              onChange={(event) => updateNight({ dim: Number(event.target.value) })}
              className="mt-2 w-full accent-[var(--accent)]"
            />
          </div>

          <div className="rounded-2xl bg-[var(--bg)] px-3 py-2">
            <p className="text-sm">模式</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {nightModes.map((option) => {
                const selected = night.mode === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateNight({ mode: option.value })}
                    className={`flex min-h-12 flex-col items-center justify-center rounded-xl px-2 text-xs ${
                      selected
                        ? 'bg-[var(--accent)] text-[var(--bg)]'
                        : 'bg-[var(--surface-2)] text-[var(--text)]'
                    }`}
                  >
                    <span className="font-medium">{option.label}</span>
                    <span className="mt-0.5 text-[10px] opacity-70">{option.hint}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <SettingToggle
            label="防烧屏位移"
            hint={
              tier === 'low'
                ? '低端档不启用；压暗期间整数像素轻微轮换'
                : '压暗期间整数像素轻微轮换，降低固定画面烧屏'
            }
            checked={night.pixelShift}
            onChange={(on) => updateNight({ pixelShift: on })}
          />

          <p className="text-[10px] leading-relaxed text-[var(--muted)]">
            只在本机保存，不同步；屏的内容与布局不变，只在显示层压暗。
          </p>
        </div>

        <p className="mt-4 text-xs tracking-[0.18em] text-[var(--muted)]">壳能力</p>
        {native && shell ? (
          <>
            <div className="mt-2 space-y-2">
              <SettingToggle
                label="常亮"
                hint="挂墙时屏幕不熄（FLAG_KEEP_SCREEN_ON）"
                checked={shell.keepAwake}
                disabled={busy}
                onChange={(on) => void toggle('keepAwake', on)}
              />
              <SettingToggle
                label="沉浸全屏"
                hint="隐藏状态栏与导航栏，边缘滑动临时唤出"
                checked={shell.immersive}
                disabled={busy}
                onChange={(on) => void toggle('immersive', on)}
              />
              <SettingToggle
                label="屏幕固定"
                hint={kioskHint(shell)}
                checked={shell.kiosk !== 'none'}
                disabled={busy}
                onChange={(on) => void toggle('kiosk', on)}
              />
              <SettingToggle
                label="开机自启"
                hint={
                  shell.deviceOwner
                    ? '专用设备模式：断电重启后自动进屏'
                    : 'Android 8/9 可保证；10+ 受系统限制，常被拦下'
                }
                checked={shell.autoStart}
                disabled={busy}
                onChange={(on) => void toggle('autoStart', on)}
              />
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--muted)]">
                App {shell.appVersion || '—'}（{shell.appBuild}）
              </p>
              <button
                type="button"
                onClick={() => void openBootSettings()}
                className="text-[11px] text-[var(--muted)] underline"
              >
                打开系统应用设置
              </button>
            </div>

            {shell.renderRecoveries > 0 ? (
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                渲染进程被回收后自动恢复 {shell.renderRecoveries} 次
              </p>
            ) : null}

            {notice ? (
              <p className="mt-2 rounded-2xl bg-[var(--bg)] p-3 text-[11px] leading-relaxed text-[var(--warn)]">
                {notice}
              </p>
            ) : null}
          </>
        ) : (
          <p className="mt-2 rounded-2xl bg-[var(--bg)] p-3 text-[11px] leading-relaxed text-[var(--muted)]">
            浏览器模式：常亮由 Web Wake Lock 提供。装成 Android App 后可开启沉浸全屏、屏幕固定与开机自启。
          </p>
        )}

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
            <dd>{shell?.keepAwake ? '原生常亮' : wakeLockLabel[wakeState]}</dd>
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

        <p className="mt-4 text-xs tracking-[0.18em] text-[var(--muted)]">
          空间共享照片 · {sharedPhotos.length}
        </p>
        {sharedPhotos.length === 0 ? (
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
            还没有收到照片。控制端在相册或照片墙里点「发送照片到屏幕」后，会存到这台设备。
          </p>
        ) : (
          <ul className="mt-2 space-y-1">
            {sharedPhotos.map((photo) => (
              <li
                key={photo.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-[11px]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{photo.name}</span>
                  <span className="text-[var(--muted)]">
                    {formatBytes(photo.bytes)} · {timeFormatter.format(photo.receivedAt)} · 空间共享
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void removeSharedPhoto(photo)}
                  className="shrink-0 text-[10px] text-[var(--danger)]"
                >
                  删除
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-[10px] leading-relaxed text-[var(--muted)]">
          照片只存在这台设备；删除会同时从相册与照片墙移除。
        </p>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">最近记录 · {logs.length}</p>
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
          <p className="mt-2 text-[11px] text-[var(--muted)]">暂无记录。</p>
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
