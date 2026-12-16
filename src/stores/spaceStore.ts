import { create } from 'zustand'
import type {
  EventPriority,
  Mode,
  Presence,
  ResetEvent,
  RuleSet,
  ScreenSpec,
  Space,
  SpaceEvent,
  Visibility,
} from '../core/model'
import type { ScreenDoc } from '../core/spec/types'
import { buildSceneDoc, sceneById } from '../core/dsl/scenes'
import { formatIssues } from '../core/spec/validate'
import {
  MAX_EVENTS,
  createPresetMode,
  mergeRoomSnapshot,
  normalizeMode,
  reduceRoom,
} from '../core/room'
import type { RoomSnapshot } from '../core/room'
import { safeValidateScreenSpec, safeValidateSpaceEvent } from '../core/schema'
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
import { parseLocalSpaceDoc, parseLocalSpaceSnapshot } from '../core/localSpace'
import type { ExistingLocalSpace } from '../core/localSpace'
import { LocalTransport } from '../transport/local'
import { NegotiatedTransport } from '../transport/negotiator'
import type { Transport, TransportKind, TransportStatus } from '../transport/types'
import { probeCapabilities } from '../platform/capabilities'
import { isDisplayRoute } from '../platform/route'
import { useDocStore, localDocKey } from './docStore'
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
  init: () => void
  /** 新建/切换到本机空间（D090）；sceneId 决定初始屏，缺省为「今天」。 */
  createLocalSpace: (options?: { name?: string; sceneId?: string }) => void
  /** 退出本机空间：清掉本机快照与文档，回到空间列表空态。 */
  leaveLocalSpace: () => void
  sendNote: (text: string, options?: NoteOptions) => void
  setPresence: (memberId: string, presence: Presence, eta?: number) => void
  removeMember: (memberId: string) => void
  updateRules: (rules: RuleSet) => void
  compilePrompt: (prompt: string) => Promise<void>
  /** 用户在生成中取消：中止请求，保留上一版屏（走查 P1-9）。 */
  cancelCompile: () => void
  applyAiCandidate: () => void
  applySceneTemplate: (id: string) => void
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
/** 当前 AI 生成的取消句柄；生成结束或取消后置空。 */
let aiAbort: AbortController | null = null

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

/**
 * 已有本机空间信息（走查 P0）。
 * `createLocalSpace()` 会重建 DEFAULT_SPACE_ID 并清空文档，所以新建/加入入口
 * 必须先问一次；这里只读 localStorage，不改 store。
 */
export function readExistingLocalSpace(): ExistingLocalSpace | null {
  try {
    const fromSnapshot = parseLocalSpaceSnapshot(localStorage.getItem(storageKey(DEFAULT_SPACE_ID)))
    if (fromSnapshot) return fromSnapshot
    return parseLocalSpaceDoc(localStorage.getItem(localDocKey(DEFAULT_SPACE_ID)))
  } catch {
    return null
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

/** 用户主动退出本机空间后记住"没有空间"，下次打开停在空间列表空态。 */
const NO_LOCAL_SPACE_KEY = 'third-screen:no-local-space:v1'

function hasNoLocalSpace(): boolean {
  try {
    return localStorage.getItem(NO_LOCAL_SPACE_KEY) === '1'
  } catch {
    return false
  }
}

function setNoLocalSpace(value: boolean): void {
  try {
    if (value) localStorage.setItem(NO_LOCAL_SPACE_KEY, '1')
    else localStorage.removeItem(NO_LOCAL_SPACE_KEY)
  } catch {
    // 隐私模式下写不进去时只影响下次启动，不阻塞本次操作
  }
}

type StoreSet = (
  partial: Partial<SpaceStore> | ((state: SpaceStore) => Partial<SpaceStore>),
) => void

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

  init: () => {
    if (get().ready) return

    const now = Date.now()
    const session = resolveCloudSession()

    // D090/D093：主动退出本机空间后不再自动播种，让空间列表能显示首次空态。
    if (!session && hasNoLocalSpace()) {
      set({ ready: true, space: null, spec: null, mode: null, events: [], privateEvents: [] })
      return
    }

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

    // 令牌可能在服务端被吊销；进空间前探一次，让界面给「重新加入」而不是空屏。
    if (session) {
      void (async () => {
        const link = await probeSpaceRequest(session)
        if (get().cloud?.spaceId !== session.spaceId) return
        // 网络失败不误判为令牌失效。
        if (link === 'offline') return
        set({
          apiBaseLink: link,
          apiBaseNotice: link === 'ok' ? null : describeSessionSwitch(link).message,
        })
      })()
    }
  },

  createLocalSpace: (options) => {
    setNoLocalSpace(false)

    const now = Date.now()
    const base = createSeedSpace(now)
    const name = options?.name?.trim().slice(0, 24) || '我的空间'
    const space: Space = { ...base, id: DEFAULT_SPACE_ID, name, createdAt: now }
    const spec = buildTodaySpec(space, now).spec
    const mode = createPresetMode(spec)
    const events: SpaceEvent[] = []

    set({
      space,
      spec,
      mode,
      events,
      privateEvents: [],
      ready: true,
      cloud: null,
      transportKind: 'local',
      aiCandidate: null,
      aiError: null,
      aiIssues: [],
      aiNotice: null,
    })
    persist({ space, spec, mode, events })
    void initSync(space.id)

    // 新建空间不带旧文档：先把 docStore 指向这个 id，再清掉它自己的旧文档。
    const docStore = useDocStore.getState()
    docStore.init(space.id, spec)
    docStore.reset()

    const sceneId = options?.sceneId
    const built = sceneId ? buildSceneDoc(sceneId) : null
    if (built?.ok) docStore.applyDoc(built.doc)
    else docStore.ensureDoc()

    if (!transport) mountTransport(null, space.id, set, get)
  },

  leaveLocalSpace: () => {
    const { space } = get()
    setNoLocalSpace(true)
    if (space) clearLocalSpace(space.id)
    useDocStore.getState().reset()
    transport?.close()
    transport = null

    set({
      space: null,
      spec: null,
      mode: null,
      events: [],
      privateEvents: [],
      ready: true,
      cloud: null,
      transportKind: 'local',
      online: false,
      status: 'offline',
      aiCandidate: null,
    })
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

    aiAbort?.abort()
    aiAbort = new AbortController()
    const signal = aiAbort.signal

    set({ aiBusy: true, aiError: null, aiIssues: [], aiNotice: null, aiCandidate: null })
    try {
      const docStore = useDocStore.getState()
      if (!docStore.doc) docStore.ensureDoc()
      const currentDoc = useDocStore.getState().doc ?? undefined
      const result = await compilePromptRequest(cloud, trimmed, currentDoc, signal)
      if (signal.aborted) return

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
      // 取消不是失败：不弹错误，也不清掉用户输入。
      if (signal.aborted) return
      const issues =
        error instanceof AiCompileError
          ? error.issues.map(
              (item) => `${item.layer} · ${item.path.join('.') || '(root)'}: ${item.message}`,
            )
          : []
      set({ aiError: errorMessage(error), aiIssues: issues, aiCandidate: null })
    } finally {
      if (aiAbort?.signal === signal) aiAbort = null
      set({ aiBusy: false })
    }
  },

  cancelCompile: () => {
    if (!aiAbort) return
    aiAbort.abort()
    aiAbort = null
    set({ aiBusy: false, aiError: null, aiIssues: [], aiNotice: '已取消生成，屏端保持上一版' })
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
      window.location.assign(`/s/${session.spaceId}`)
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
      window.location.assign(`/s/${session.spaceId}`)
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
