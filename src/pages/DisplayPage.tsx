import { useEffect, useMemo, useRef, useState } from 'react'
import { DisplayShell } from '../renderer/DisplayShell'
import { DisplayOnboarding, onboardingDone } from '../renderer/DisplayOnboarding'
import { NightOverlay } from '../renderer/NightOverlay'
import { useNightMode } from '../renderer/use-night-mode'
import { deriveTickerSpec, getQuietState, tickerIntervalFor } from '../core/scheduler'
import { boardFeedItems } from '../core/board'
import { migrateScreenSpec } from '../core/spec/migrate'
import { formatBytes } from '../core/photoTransfer'
import { startPhotoInbox, subscribeReceivedPhoto } from '../data/client/photoInbox'
import { useClockNow } from '../renderer/clock-source'
import type { WidgetRuntime } from '../renderer/runtime'
import { useWakeLock } from '../platform/wake-lock'
import { useDeviceStore } from '../stores/deviceStore'
import { useDisplayStore } from '../stores/displayStore'
import { useDocStore } from '../stores/docStore'
import { useShellStore } from '../stores/shellStore'
import { useSpaceStore } from '../stores/spaceStore'
import { DisplaySettings } from './DisplaySettings'
import { DisplayJoinScreen, DisplayJoinSheet, DisplayWelcome } from './DisplayJoin'

/**
 * 显示端入口：先判断这台设备是单机还是某个空间的屏（App 首次打开二选一），
 * 再进入真正的渲染运行时。判定失败也不会白屏——选择页与加入页都自带提示。
 */
export function DisplayPage() {
  const ready = useDisplayStore((state) => state.ready)
  const screen = useDisplayStore((state) => state.screen)
  const init = useDisplayStore((state) => state.init)

  useEffect(() => {
    init()
  }, [init])

  if (!ready) {
    return <div className="h-[100dvh] w-full bg-[var(--bg)]" aria-busy="true" />
  }

  if (screen === 'welcome') return <DisplayWelcome />
  if (screen === 'join') return <DisplayJoinScreen />
  return <DisplayRuntime />
}

function DisplayRuntime() {
  const space = useSpaceStore((state) => state.space)
  const spec = useSpaceStore((state) => state.spec)
  const events = useSpaceStore((state) => state.events)
  const cloud = useSpaceStore((state) => state.cloud)
  const status = useSpaceStore((state) => state.status)
  const init = useSpaceStore((state) => state.init)
  const reconnect = useSpaceStore((state) => state.reconnect)

  const session = useDisplayStore((state) => state.session)
  const link = useDisplayStore((state) => state.link)
  const joinOpen = useDisplayStore((state) => state.joinOpen)
  const openJoin = useDisplayStore((state) => state.openJoin)
  const closeJoin = useDisplayStore((state) => state.closeJoin)

  const tier = useDeviceStore((state) => state.tier)
  const initDevice = useDeviceStore((state) => state.init)

  const editableDoc = useDocStore((state) => state.doc)
  const initDoc = useDocStore((state) => state.init)

  const now = useClockNow()
  const [tickerIndex, setTickerIndex] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [wakeHintDismissed, setWakeHintDismissed] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [photoNotice, setPhotoNotice] = useState<string | null>(null)
  const wakeState = useWakeLock(true)
  const night = useNightMode(tier, now)

  // App 内常亮由原生壳负责，Web Wake Lock 只作二次兜底
  const native = useShellStore((state) => state.native)
  const initShell = useShellStore((state) => state.init)
  const nativeKeepAwake = useShellStore((state) => state.state?.keepAwake ?? false)

  useEffect(() => {
    void initShell()
  }, [initShell])

  // 首帧稳定后再弹引导：不把引导的渲染算进首屏长任务。
  useEffect(() => {
    if (onboardingDone()) return
    // 测试隔离开关：自动化用例不弹引导，避免遮挡屏端设置等真实交互。
    if (new URLSearchParams(window.location.search).has('noOnboarding')) return
    const timer = window.setTimeout(() => setOnboardingOpen(true), 900)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    init()
    initDevice()
  }, [init, initDevice])

  useEffect(() => {
    if (space) initDoc(space.id, spec)
  }, [space, spec, initDoc])

  const tickerInterval = tickerIntervalFor(space?.rules.tickerIntervalMs ?? 20_000, tier)

  // 低端停掉 ticker 轮播、中端降频；使用可编辑 v2 文档时不需要 v1 ticker。
  useEffect(() => {
    if (tickerInterval <= 0 || editableDoc) return
    const timer = setInterval(() => setTickerIndex((index) => index + 1), tickerInterval)
    return () => clearInterval(timer)
  }, [tickerInterval, editableDoc])

  // 有可编辑 v2 文档时不再推导 v1 快层与迁移，避免每次分钟 tick 都白算一遍。
  const liveSpec = useMemo(
    () =>
      !editableDoc && space && spec
        ? deriveTickerSpec(spec, space, events, now, tickerIndex)
        : null,
    [editableDoc, space, spec, events, now, tickerIndex],
  )

  const liveDoc = useMemo(
    () =>
      !editableDoc && liveSpec
        ? migrateScreenSpec(liveSpec, { id: 'scr_display', now: 0 })
        : null,
    [editableDoc, liveSpec],
  )
  const doc = editableDoc ?? liveDoc

  const quiet = useMemo(
    () => (space ? getQuietState(space, events, now) : null),
    [space, events, now],
  )

  const runtime = useMemo<WidgetRuntime>(() => {
    const members = space?.members ?? []
    return {
      now,
      perfTier: tier,
      mode: 'display',
      canWrite: true,
      feed: boardFeedItems(events, members, { order: 'score', now, limit: 200 }),
      silent: quiet?.active ?? false,
      urgentCount: quiet?.queuedUrgent ?? 0,
      screenId: doc?.id,
    }
  }, [doc, events, tier, now, quiet, space])

  // 照片接收只发生在屏端：校验通过才落库，当前组件是相册/照片墙时靠数据通知即时刷新。
  const docRef = useRef(doc)
  useEffect(() => {
    docRef.current = doc
  }, [doc])

  useEffect(() => {
    const stopInbox = startPhotoInbox()
    const unsubscribe = subscribeReceivedPhoto((photo) => {
      const onScreen = docRef.current?.blocks.some(
        (block) =>
          (block.widget === 'album' || block.widget === 'photo-wall') &&
          String(block.props.albumId ?? 'default') === photo.albumId,
      )
      if (onScreen) return
      setPhotoNotice(
        photo.duplicate
          ? '收到一张照片 · 之前已存过，未重复占用空间'
          : `收到一张照片 · 已存到本机相册（${formatBytes(photo.bytes)}）`,
      )
    })
    return () => {
      unsubscribe()
      stopInbox()
    }
  }, [])

  useEffect(() => {
    if (!photoNotice) return
    const timer = window.setTimeout(() => setPhotoNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [photoNotice])

  if (!space || !doc) {
    return <div className="h-[100dvh] w-full bg-[var(--bg)]" />
  }

  const hasPresentMember = space.members.some((member) => member.presence === 'here')

  const showWakeHint =
    !nativeKeepAwake &&
    !wakeHintDismissed &&
    !settingsOpen &&
    (wakeState === 'unsupported' || wakeState === 'denied')

  // 令牌失效与断网分开提示：前者要重新加入，后者只需要重连。
  const linkBroken = Boolean(session) && (link === 'invalid' || link === 'missing')

  return (
    <DisplayShell
      doc={doc}
      perfTier={tier}
      showPresent={hasPresentMember}
      runtime={runtime}
      className="h-[100dvh]"
      nightShift={night.shift}
    >
      <NightOverlay view={night} now={now} tier={tier} />

      {quiet?.active ? (
        <div className="absolute inset-0 z-[5] bg-[var(--bg)]">
          <QuietView quiet={quiet} />
        </div>
      ) : null}

      {linkBroken ? (
        <div className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-full bg-[var(--surface)] px-3 py-1 text-[11px] text-[var(--danger)]">
          <span>
            {link === 'missing' ? '空间不存在' : '空间不存在或令牌已失效'} · 保留最后一帧
          </span>
          <button type="button" onClick={openJoin} className="underline">
            重新加入
          </button>
        </div>
      ) : cloud && status !== 'online' ? (
        <div className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-full bg-[var(--surface)] px-3 py-1 text-[11px] text-[var(--muted)]">
          <span>
            {status === 'connecting'
              ? '正在连接云端'
              : status === 'degraded'
                ? '云端连接不稳定 · 保留最后一帧'
                : '云端已断开 · 保留最后一帧'}
          </span>
          {session ? (
            <button type="button" onClick={reconnect} className="underline">
              重试
            </button>
          ) : null}
        </div>
      ) : null}

      {photoNotice ? (
        <div
          role="status"
          className="pointer-events-none absolute bottom-14 left-1/2 z-10 -translate-x-1/2 rounded-full bg-[var(--surface)] px-3 py-1 text-[11px] text-[var(--muted)]"
        >
          {photoNotice}
        </div>
      ) : null}

      {showWakeHint ? (
        <div className="absolute bottom-4 left-4 z-10 max-w-[80%] rounded-2xl bg-[var(--surface)] px-3 py-2 text-[11px] leading-relaxed text-[var(--warn)]">
          <p>这台设备无法保持常亮，建议用 Fully Kiosk Browser 开启全屏与常亮。</p>
          <button
            type="button"
            onClick={() => setWakeHintDismissed(true)}
            aria-label="关闭常亮提示"
            className="mt-1 text-[11px] text-[var(--muted)]"
          >
            知道了
          </button>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        aria-label="屏端设置"
        className="absolute bottom-2 right-2 z-10 flex size-9 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--muted)] opacity-25 transition-opacity hover:opacity-80 focus:opacity-100"
      >
        <span aria-hidden="true">···</span>
      </button>

      {onboardingOpen ? (
        <DisplayOnboarding native={native} onClose={() => setOnboardingOpen(false)} />
      ) : null}

      {settingsOpen ? (
        <DisplaySettings
          wakeState={wakeState}
          onJoin={openJoin}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      {joinOpen ? <DisplayJoinSheet onClose={closeJoin} /> : null}
    </DisplayShell>
  )
}

function QuietView({ quiet }: { quiet: NonNullable<ReturnType<typeof getQuietState>> }) {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center text-center opacity-60"
      style={{ gap: 'calc(3 * var(--fsu))', paddingInline: 'calc(8 * var(--fsu))' }}
    >
      <p
        className="tracking-[0.32em] text-[var(--muted)]"
        style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
      >
        安静时段
      </p>

      <p className="font-medium" style={{ fontSize: 'calc(6 * var(--fsu) * var(--font-scale, 1))' }}>
        {quiet.sleeping} 人在睡
      </p>

      {quiet.queuedUrgent > 0 ? (
        <p
          className="text-[var(--warn)]"
          style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {quiet.queuedUrgent} 条紧急留言排队中
        </p>
      ) : null}

      {quiet.wakeMessage ? (
        <p
          className="max-w-[80%] text-[var(--text)]"
          style={{ fontSize: 'calc(4.4 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {quiet.wakeMessage.payload.text.slice(0, 30)}
        </p>
      ) : null}
    </div>
  )
}
