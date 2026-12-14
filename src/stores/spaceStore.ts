import { create } from 'zustand'
import type {
  EventPriority,
  Mode,
  ModeEvent,
  Presence,
  ResetEvent,
  RuleSet,
  ScreenSpec,
  Space,
  SpaceEvent,
  Visibility,
  VoteEvent,
  Widget,
} from '../core/model'
import type { ScreenDoc } from '../core/spec/types'
import { buildSceneDoc, sceneById } from '../core/dsl/scenes'
import { formatIssues } from '../core/spec/validate'
import { MAX_EVENTS, createPresetMode, mergeRoomSnapshot, normalizeMode, reduceRoom } from '../core/room'
import type { RoomSnapshot } from '../core/room'
import { safeValidateScreenSpec, safeValidateSpaceEvent } from '../core/schema'
import { TEMPLATES, buildTemplateSpec, templateForSpaceType } from '../core/templates'
import type { TemplateId } from '../core/templates'
import { buildTodaySpec } from '../core/today'
import {
  createSeedEvents,
  createSeedSpace,
  createSeedSpec,
  DEFAULT_SPACE_ID,
  ME_ID,
} from '../data/seed'
import {
  AiCompileError,
  clearCloudSession,
  compilePromptRequest,
  createSpaceRequest,
  issuePairingCodeRequest,
  joinSpaceRequest,
  probeSpaceRequest,
  resolveCloudSession,
  saveCloudSession,
} from '../transport/api'
import type { Intent } from '../ai/types'
import type { CloudSession, LinkProbe, PairingInfo } from '../transport/api'
import { getApiBaseUrl, writeApiBaseOverride } from '../transport/api-base'
import { describeSessionSwitch } from '../core/api-base'
import { LocalTransport } from '../transport/local'
import { NegotiatedTransport } from '../transport/negotiator'
import type { Transport, TransportKind, TransportStatus } from '../transport/types'
import { probeCapabilities } from '../platform/capabilities'
import { isDisplayRoute } from '../platform/route'
import { useDocStore } from './docStore'
import {
  flushPendingOps,
  initSync,
  receiveOps,
  receiveSnapshot,
  setSyncBridge,
} from '../data/client/sync'
import { setPhotoBridge } from '../data/client/photoShip'

const SNAPSHOT_VERSION = 1
// Android App 内 URL 不一定是 /display，统一由路由判定，保证 private 内容不进屏端。
const IS_DISPLAY = isDisplayRoute()

export interface NoteOptions {
  priority: EventPriority
  visibility: Visibility
  wake?: boolean
}

export interface AiCandidate {
  doc: ScreenDoc
  title: string
  prompt: string
  intent: Intent
}

interface SpaceStore {
  space: Space | null
  spec: ScreenSpec | null
  mode: Mode | null
  events: SpaceEvent[]
  privateEvents: SpaceEvent[]
  ready: boolean
  online: boolean
  status: TransportStatus
  transportKind: TransportKind
  cloud: CloudSession | null
  pairing: PairingInfo | null
  /** 当前生效的 Worker 地址；空串表示与页面同源。 */
  apiBase: string
  /** 切换地址后的令牌校验结果，invalid / missing 时界面提示重新加入。 */
  apiBaseLink: 'unknown' | 'checking' | LinkProbe
  apiBaseNotice: string | null
  cloudBusy: boolean
  cloudError: string | null
  aiBusy: boolean
  aiError: string | null
  aiIssues: string[]
  aiNotice: string | null
  aiCandidate: AiCandidate | null
  todayNotice: string | null
  init: () => void
  sendNote: (text: string, options?: NoteOptions) => void
  setPresence: (memberId: string, presence: Presence, eta?: number) => void
  removeMember: (memberId: string) => void
  updateRules: (rules: RuleSet) => void
  compilePrompt: (prompt: string) => Promise<void>
  applyAiCandidate: () => void
  applySceneTemplate: (id: string) => void
  undoMode: () => void
  applyTemplate: (id: TemplateId) => void
  cycleTheme: () => void
  cycleMainWidget: () => void
  cycleSentence: () => void
  sendVote: (pollId: string, choice: string) => void
  clearSpaceData: () => void
  exportSpaceData: () => void
  createCloudSpace: (name: string) => Promise<void>
  joinCloudSpace: (code: string) => Promise<void>
  /** 保存自定义服务器地址（null 恢复默认），并重连 / 校验当前令牌。 */
  commitApiBase: (base: string | null) => Promise<void>
  refreshPairingCode: () => Promise<void>
  leaveCloud: () => void
  /** 屏端离线横幅上的「重试」：立即重连，不等指数退避。 */
  reconnect: () => void
}

let transport: Transport | null = null

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `e-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function storageKey(spaceId: string): string {
  return `third-screen:snapshot:v${SNAPSHOT_VERSION}:${spaceId}`
}

function loadSnapshot(spaceId: string): RoomSnapshot | null {
  try {
    const raw = localStorage.getItem(storageKey(spaceId))
    if (!raw) return null

    const parsed = JSON.parse(raw) as {
      version?: number
      space?: Space
      spec?: ScreenSpec
      mode?: Mode | null
      events?: SpaceEvent[]
    }
    if (parsed.version !== SNAPSHOT_VERSION) return null
    if (!parsed.space || !parsed.spec || !Array.isArray(parsed.events)) return null

    return {
      space: parsed.space,
      spec: parsed.spec,
      mode: normalizeMode(parsed.mode, parsed.spec),
      events: parsed.events,
    }
  } catch {
    return null
  }
}

function persist(snapshot: RoomSnapshot): void {
  const payload = { version: SNAPSHOT_VERSION, ...snapshot }
  localStorage.setItem(storageKey(snapshot.space.id), JSON.stringify(payload))
}

function privateStorageKey(spaceId: string): string {
  return `third-screen:private:v1:${spaceId}`
}

function loadPrivateEvents(spaceId: string): SpaceEvent[] {
  if (IS_DISPLAY) return []

  try {
    const raw = localStorage.getItem(privateStorageKey(spaceId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((event) => safeValidateSpaceEvent(event)).slice(0, MAX_EVENTS)
  } catch {
    return []
  }
}

function persistPrivateEvents(spaceId: string, events: SpaceEvent[]): void {
  if (IS_DISPLAY) return
  localStorage.setItem(privateStorageKey(spaceId), JSON.stringify(events))
}

/** 退出或清空时把本机快照与私有留言一起删掉，避免残留。 */
function clearLocalSpace(spaceId: string): void {
  localStorage.removeItem(storageKey(spaceId))
  localStorage.removeItem(privateStorageKey(spaceId))
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

/** 三快捷微调里的"换一句话"使用本地句库，离线也能用。 */
const SENTENCE_BANK: Record<TemplateId, string[]> = {
  dorm: ['今晚谁最后一个走？记得关窗', '今天也要好好吃饭', '有事就说，别憋着'],
  home: ['出门记得带钥匙', '回来先喝口水', '灯为你留着'],
  desk: ['先做最重要的一件事', '把手机放远一点', '一次只做一件事'],
}

function templateIdOf(space: Space): TemplateId {
  return templateForSpaceType(space.type).id
}

function nextTargetDate(days = 30): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

type StoreSet = (
  partial: Partial<SpaceStore> | ((state: SpaceStore) => Partial<SpaceStore>),
) => void

/** 模板、配色、组件、句子四类微调都收敛到这里，保证同步与历史行为一致。 */
function commitMode(
  get: () => SpaceStore,
  set: StoreSet,
  spec: ScreenSpec,
  title: string,
  notice: string,
): void {
  const { space, spec: currentSpec, mode, events } = get()
  if (!space) return

  const event: ModeEvent = {
    id: createId(),
    type: 'mode',
    authorId: ME_ID,
    createdAt: Date.now(),
    priority: 'normal',
    visibility: 'space',
    payload: { spec, title: title.slice(0, 24), source: 'manual' },
  }

  transport?.send(event)

  const baseSpec = currentSpec ?? spec
  const next = reduceRoom(
    { space, spec: baseSpec, mode: mode ?? createPresetMode(baseSpec), events },
    event,
  )
  set({
    space: next.space,
    spec: next.spec,
    mode: next.mode,
    events: next.events,
    aiCandidate: null,
    todayNotice: notice,
  })
  persist(next)
}

/**
 * 建连与订阅的唯一入口：首次初始化与切换服务器地址都走这里，
 * 保证旧连接彻底关掉、新地址重新握手。
 */
function mountTransport(
  session: CloudSession | null,
  spaceId: string,
  set: StoreSet,
  get: () => SpaceStore,
): void {
  transport?.close()

  // 测试隔离：URL 带 noP2P 时强制走纯 Cloud，便于验证断线补发等纯云端行为。
  const disableP2P =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('noP2P')

  transport = session
    ? new NegotiatedTransport({
        token: session.token,
        baseUrl: getApiBaseUrl(),
        webRTCSupported: probeCapabilities().webRTC && !disableP2P,
        onKindChange: (kind) => set({ transportKind: kind }),
      })
    : new LocalTransport()

  transport.subscribeStatus((status) => {
    set({ status, online: status === 'online' })
    if (status === 'online') flushPendingOps()
  })

  transport.subscribeOps((ops) => {
    void receiveOps(ops)
  })

  setSyncBridge({
    sendOps: (ops) => {
      if (!transport || transport.status() === 'offline') return false
      transport.sendOps(ops)
      return true
    },
  })

  // 照片只走直连：bridge 不缓存、不排队，没有 P2P 时明确返回 none（D084）。
  setPhotoBridge({
    link: () => transport?.photoLink() ?? 'none',
    send: (frame) => transport?.sendPhoto(frame) ?? -1,
    subscribe: (handler) => transport?.subscribePhoto(handler) ?? (() => {}),
  })

  transport.subscribeSnapshot((incoming) => {
    if (session && incoming.space.id !== session.spaceId) return

    const validation = safeValidateScreenSpec(incoming.spec)
    if (!validation.ok) return

    const snapshot: RoomSnapshot = {
      space: incoming.space,
      spec: validation.spec,
      mode: normalizeMode(incoming.mode, validation.spec),
      events: incoming.events.filter((event) => safeValidateSpaceEvent(event)).slice(0, MAX_EVENTS),
    }

    // 快照可能早于 P2P 直达事件落库，合并而不是整表替换，避免消息短暂消失（FLAKE-01）。
    const local: RoomSnapshot = {
      space: get().space ?? snapshot.space,
      spec: get().spec ?? snapshot.spec,
      mode: get().mode,
      events: get().events,
    }
    const next = mergeRoomSnapshot(local, snapshot)

    set({
      space: next.space,
      spec: next.spec,
      mode: next.mode,
      events: next.events,
      aiCandidate: null,
    })
    persist(next)

    // 新端入房或断线重连：合并快照里的 todo / calendar 全量状态。
    void receiveSnapshot(incoming.sync)
  })

  transport.subscribe((event) => {
    if (!safeValidateSpaceEvent(event)) return

    set((state) => {
      if (!state.space || !state.spec) return state

      const current: RoomSnapshot = {
        space: state.space,
        spec: state.spec,
        mode: state.mode,
        events: state.events,
      }
      const next = reduceRoom(current, event)
      if (next === current) return state

      persist(next)
      return {
        space: next.space,
        spec: next.spec,
        mode: next.mode,
        events: next.events,
      }
    })
  })

  void transport.connect(spaceId)
}

const MAIN_VARIANTS = ['presence', 'countdown', 'note', 'list', 'metric'] as const
type MainVariant = (typeof MAIN_VARIANTS)[number]

function mainWidgetFor(type: MainVariant): Widget {
  const base = {
    id: `w-main-${type}`,
    slot: 'main' as const,
    visibility: 'space' as const,
  }

  if (type === 'presence') return { ...base, type, props: { show: 'list' } }
  if (type === 'countdown') {
    return { ...base, type, props: { label: '下一个节点', target: nextTargetDate(30) } }
  }
  if (type === 'note') {
    return { ...base, type, props: { text: '换一句想在屏上看到的话' } }
  }
  if (type === 'list') {
    return {
      ...base,
      type,
      props: { title: '今天', items: '第一件事\n第二件事\n第三件事' },
    }
  }
  return { ...base, type, props: { label: '今天完成', value: '0', unit: '件' } }
}

export const useSpaceStore = create<SpaceStore>((set, get) => ({
  space: null,
  spec: null,
  mode: null,
  events: [],
  privateEvents: [],
  ready: false,
  online: false,
  status: 'offline',
  transportKind: 'local',
  cloud: null,
  pairing: null,
  apiBase: getApiBaseUrl(),
  apiBaseLink: 'unknown',
  apiBaseNotice: null,
  cloudBusy: false,
  cloudError: null,
  aiBusy: false,
  aiError: null,
  aiIssues: [],
  aiNotice: null,
  aiCandidate: null,
  todayNotice: null,

  init: () => {
    if (get().ready) return

    const now = Date.now()
    const session = resolveCloudSession()
    const cached = loadSnapshot(session?.spaceId ?? DEFAULT_SPACE_ID)
    const baseSpace = session
      ? { ...createSeedSpace(now), id: session.spaceId, name: '共享空间' }
      : createSeedSpace(now)

    const space = cached?.space ?? baseSpace
    // 本地缓存可能来自旧版本；校验失败就回退到"今天"，保证首屏永远有内容。
    const cachedSpec = cached?.spec && safeValidateScreenSpec(cached.spec).ok ? cached.spec : null
    const spec = cachedSpec ?? buildTodaySpec(space, now).spec
    const mode = cachedSpec ? (cached?.mode ?? createPresetMode(spec)) : createPresetMode(spec)
    const events = cached?.events ?? (session ? [] : createSeedEvents(now))
    const privateEvents = loadPrivateEvents(space.id)

    set({
      space,
      spec,
      mode,
      events,
      privateEvents,
      ready: true,
      cloud: session,
      transportKind: session ? 'cloud' : 'local',
    })
    persist({ space, spec, mode, events })

    // todo / calendar 的字段级同步状态独立持久化，与本机数据层共用同一空间 id（D046）。
    void initSync(space.id)

    if (transport) return
    mountTransport(session, space.id, set, get)
  },

  sendNote: (text, options) => {
    const trimmed = text.trim()
    const { space, events, privateEvents } = get()
    if (!trimmed || !space) return

    const priority = options?.priority ?? 'normal'
    const visibility = options?.visibility ?? 'space'
    const event: SpaceEvent = {
      id: createId(),
      type: 'message',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority,
      visibility,
      payload: { text: trimmed, wake: priority === 'urgent' ? options?.wake === true : undefined },
    }

    if (visibility === 'private') {
      const nextPrivate = [event, ...privateEvents].slice(0, MAX_EVENTS)
      set({ privateEvents: nextPrivate })
      persistPrivateEvents(space.id, nextPrivate)
      return
    }

    transport?.send(event)

    const spec = get().spec ?? createSeedSpec(space)
    const mode = get().mode ?? createPresetMode(spec)
    const next = reduceRoom({ space, spec, mode, events }, event)
    set({ space: next.space, spec: next.spec, mode: next.mode, events: next.events })
    persist(next)
  },

  setPresence: (memberId, presence, eta) => {
    const { space, events } = get()
    if (!space) return

    const spec = get().spec ?? createSeedSpec(space)
    const event: SpaceEvent = {
      id: createId(),
      type: 'presence',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: { memberId, presence, eta: presence === 'away' ? eta : undefined },
    }

    transport?.send(event)

    const mode = get().mode ?? createPresetMode(spec)
    const next = reduceRoom({ space, spec, mode, events }, event)
    set({ space: next.space, spec: next.spec, mode: next.mode, events: next.events })
    persist(next)
  },

  removeMember: (memberId) => {
    const { space, events } = get()
    if (!space) return

    const me = space.members.find((member) => member.id === ME_ID)
    if (me?.role !== 'owner') return
    if (memberId === ME_ID) return

    const spec = get().spec ?? createSeedSpec(space)
    const event: SpaceEvent = {
      id: createId(),
      type: 'member',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: { memberId, action: 'remove' },
    }

    transport?.send(event)

    const mode = get().mode ?? createPresetMode(spec)
    const next = reduceRoom({ space, spec, mode, events }, event)
    set({ space: next.space, spec: next.spec, mode: next.mode, events: next.events })
    persist(next)
  },

  updateRules: (rules) => {
    const { space, events } = get()
    if (!space) return

    const me = space.members.find((member) => member.id === ME_ID)
    if (me?.role !== 'owner') return

    const spec = get().spec ?? createSeedSpec(space)
    const event: SpaceEvent = {
      id: createId(),
      type: 'rules',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: { rules },
    }

    transport?.send(event)

    const mode = get().mode ?? createPresetMode(spec)
    const next = reduceRoom({ space, spec, mode, events }, event)
    set({ space: next.space, spec: next.spec, mode: next.mode, events: next.events })
    persist(next)
  },

  compilePrompt: async (prompt) => {
    const trimmed = prompt.trim()
    const { cloud, aiBusy } = get()

    if (!trimmed) {
      set({ aiError: '先写一句你想让屏显示什么', aiIssues: [], aiNotice: null })
      return
    }
    if (!cloud) {
      set({ aiError: 'AI 造屏需要先创建云端空间', aiIssues: [], aiNotice: null })
      return
    }
    if (aiBusy) return

    set({ aiBusy: true, aiError: null, aiIssues: [], aiNotice: null, aiCandidate: null })
    try {
      const docStore = useDocStore.getState()
      if (!docStore.doc) docStore.ensureDoc()
      const currentDoc = useDocStore.getState().doc ?? undefined
      const result = await compilePromptRequest(cloud, trimmed, currentDoc)

      if (result.intent === 'action') {
        set({
          aiCandidate: null,
          aiIssues: [],
          aiNotice: result.message ?? '这是一条状态或动作，不生成新屏',
        })
        return
      }

      if (!result.doc) {
        set({ aiError: '模型没有返回可用的屏', aiIssues: [] })
        return
      }

      set({
        aiCandidate: {
          doc: result.doc,
          title: result.title ?? result.doc.title,
          prompt: trimmed,
          intent: result.intent,
        },
        aiIssues: [],
        aiNotice: result.cached ? '命中 10 分钟内缓存' : null,
      })
    } catch (error) {
      const issues =
        error instanceof AiCompileError
          ? error.issues.map((item) => `${item.layer} · ${item.path.join('.') || '(root)'}: ${item.message}`)
          : []
      set({ aiError: errorMessage(error), aiIssues: issues, aiCandidate: null })
    } finally {
      set({ aiBusy: false })
    }
  },

  applyAiCandidate: () => {
    const { aiCandidate } = get()
    if (!aiCandidate) return

    const docStore = useDocStore.getState()
    if (!docStore.applyDoc(aiCandidate.doc)) {
      set({ aiError: docStore.error ?? '应用失败，请检查屏幕文档', aiIssues: [] })
      return
    }

    set({
      aiCandidate: null,
      aiIssues: [],
      aiNotice: '已应用到屏端',
    })
  },

  applySceneTemplate: (id) => {
    const template = sceneById(id)
    if (!template) {
      set({ aiError: `未知模板 ${id}`, aiIssues: [] })
      return
    }

    const result = buildSceneDoc(id)
    if (!result.ok) {
      set({
        aiError: `模板「${template.name}」未通过校验：${formatIssues(result.issues)}`,
        aiIssues: result.issues.map(
          (item) => `${item.layer} · ${item.path.join('.') || '(root)'}: ${item.message}`,
        ),
      })
      return
    }

    const docStore = useDocStore.getState()
    if (!docStore.applyDoc(result.doc)) {
      set({ aiError: docStore.error ?? '模板应用失败', aiIssues: [] })
      return
    }

    set({
      aiCandidate: null,
      aiError: null,
      aiIssues: [],
      aiNotice: `已套用「${template.name}」，可继续在编辑器里修改`,
    })
  },

  undoMode: () => {
    const { space, spec, mode, events } = get()
    if (!space) return

    const currentSpec = spec ?? createSeedSpec(space)
    const currentMode = mode ?? createPresetMode(currentSpec)
    const previous = currentMode.history[0]

    if (!previous) {
      set({ aiError: '没有可撤销的上一版' })
      return
    }

    const event: ModeEvent = {
      id: createId(),
      type: 'mode',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: {
        spec: previous,
        title: currentMode.title,
        source: 'manual',
      },
    }

    transport?.send(event)

    const next = reduceRoom({ space, spec: currentSpec, mode: currentMode, events }, event)
    set({
      space: next.space,
      spec: next.spec,
      mode: next.mode,
      events: next.events,
      aiCandidate: null,
      aiNotice: '已撤销到上一版',
    })
    persist(next)
  },

  applyTemplate: (id) => {
    const { space } = get()
    if (!space) return

    const template = TEMPLATES.find((item) => item.id === id) ?? TEMPLATES[0]
    commitMode(get, set, buildTemplateSpec(id, space), template.name, `已切换到「${template.name}」`)
  },

  cycleTheme: () => {
    const { space, spec } = get()
    if (!space || !spec) return

    const index = TEMPLATES.findIndex((item) => item.theme.mode === spec.theme.mode)
    const next = TEMPLATES[(index + 1) % TEMPLATES.length]
    const nextSpec: ScreenSpec = {
      ...spec,
      theme: { ...spec.theme, mode: next.theme.mode, accent: next.theme.accent },
    }

    commitMode(get, set, nextSpec, spec.meta.title, `配色已换成「${next.name}」`)
  },

  cycleMainWidget: () => {
    const { space, spec } = get()
    if (!space || !spec) return

    const primary = spec.slots.main[0]
    const current = MAIN_VARIANTS.findIndex((item) => item === primary?.type)
    const nextType = MAIN_VARIANTS[(current + 1) % MAIN_VARIANTS.length]

    const main =
      nextType === 'presence'
        ? [mainWidgetFor('presence')]
        : [
            mainWidgetFor(nextType),
            {
              id: 'w-main-presence-count',
              type: 'presence' as const,
              slot: 'main' as const,
              props: { show: 'count' },
              visibility: 'space' as const,
            },
          ]

    const nextSpec: ScreenSpec = { ...spec, slots: { ...spec.slots, main } }
    commitMode(get, set, nextSpec, spec.meta.title, `主内容已换成 ${nextType}`)
  },

  cycleSentence: () => {
    const { space, spec } = get()
    if (!space || !spec) return

    const bank = SENTENCE_BANK[templateIdOf(space)]
    const tickerNote = spec.slots.ticker.find((widget) => widget.type === 'note')
    const currentText = typeof tickerNote?.props.text === 'string' ? tickerNote.props.text : ''
    const index = bank.indexOf(currentText)
    const text = bank[(index + 1) % bank.length]

    const ticker = tickerNote
      ? spec.slots.ticker.map((widget) =>
          widget.id === tickerNote.id ? { ...widget, props: { ...widget.props, text } } : widget,
        )
      : [
          ...spec.slots.ticker,
          {
            id: 'w-ticker-sentence',
            type: 'note' as const,
            slot: 'ticker' as const,
            props: { text },
            visibility: 'space' as const,
          },
        ]

    const nextSpec: ScreenSpec = { ...spec, slots: { ...spec.slots, ticker } }
    commitMode(get, set, nextSpec, spec.meta.title, '已换一句')
  },

  sendVote: (pollId, choice) => {
    const { space, spec, mode, events } = get()
    if (!space) return

    const event: VoteEvent = {
      id: createId(),
      type: 'vote',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: { pollId, choice },
    }

    transport?.send(event)

    const currentSpec = spec ?? createSeedSpec(space)
    const next = reduceRoom(
      { space, spec: currentSpec, mode: mode ?? createPresetMode(currentSpec), events },
      event,
    )
    set({ space: next.space, spec: next.spec, mode: next.mode, events: next.events })
    persist(next)
  },

  clearSpaceData: () => {
    const { space, spec, mode, events } = get()
    if (!space) return

    const currentSpec = spec ?? createSeedSpec(space)
    const todaySpec = buildTodaySpec(space, Date.now()).spec
    const event: ResetEvent = {
      id: createId(),
      type: 'reset',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: { spec: todaySpec },
    }

    transport?.send(event)

    const next = reduceRoom(
      { space, spec: currentSpec, mode: mode ?? createPresetMode(currentSpec), events },
      event,
    )

    set({
      space: next.space,
      spec: next.spec,
      mode: next.mode,
      events: next.events,
      privateEvents: [],
      aiCandidate: null,
      aiNotice: '空间数据已清空',
    })
    persist(next)
    persistPrivateEvents(space.id, [])
  },

  exportSpaceData: () => {
    const { space, spec, mode, events } = get()
    if (!space || !spec) return

    const payload = {
      version: 1,
      app: __APP_VERSION__,
      exportedAt: new Date().toISOString(),
      space,
      spec,
      mode,
      events,
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `third-screen-${space.id}.json`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },

  createCloudSpace: async (name) => {
    set({ cloudBusy: true, cloudError: null })
    try {
      const session = await createSpaceRequest(name)
      saveCloudSession(session)
      window.location.assign('/')
    } catch (error) {
      set({ cloudError: errorMessage(error), cloudBusy: false })
    }
  },

  joinCloudSpace: async (code) => {
    const trimmed = code.trim()
    if (!/^\d{6}$/.test(trimmed)) {
      set({ cloudError: '请输入 6 位配对码' })
      return
    }

    set({ cloudBusy: true, cloudError: null })
    try {
      const session = await joinSpaceRequest(trimmed)
      saveCloudSession(session)
      window.location.assign('/')
    } catch (error) {
      set({ cloudError: errorMessage(error), cloudBusy: false })
    }
  },

  commitApiBase: async (base) => {
    writeApiBaseOverride(base)

    const { cloud, space } = get()
    set({
      apiBase: getApiBaseUrl(),
      apiBaseLink: 'unknown',
      apiBaseNotice: null,
      // 旧配对码属于旧服务器，切换后必须重新签发。
      pairing: null,
      cloudError: null,
    })

    if (!cloud || !space) {
      set({
        apiBaseNotice: base ? '服务器地址已保存，加入空间时生效' : '已恢复默认服务器地址',
      })
      return
    }

    set({ transportKind: 'cloud', status: 'connecting', apiBaseLink: 'checking' })
    mountTransport(cloud, space.id, set, get)

    const link = await probeSpaceRequest(cloud)
    const check = describeSessionSwitch(link)
    set({ apiBaseLink: link, apiBaseNotice: check.message, pairing: null })

    if (link === 'ok') void get().refreshPairingCode()
  },

  refreshPairingCode: async () => {
    const { cloud } = get()
    if (!cloud) return

    set({ cloudBusy: true, cloudError: null })
    try {
      const pairing = await issuePairingCodeRequest(cloud)
      set({ pairing })
    } catch (error) {
      set({ cloudError: errorMessage(error) })
    } finally {
      set({ cloudBusy: false })
    }
  },

  leaveCloud: () => {
    const { space } = get()
    if (space) clearLocalSpace(space.id)
    clearCloudSession()
    window.location.assign('/')
  },

  reconnect: () => {
    transport?.retry?.()
  },
}))
