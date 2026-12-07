import { create } from 'zustand'
import type {
  EventPriority,
  Mode,
  ModeEvent,
  Presence,
  RuleSet,
  ScreenSpec,
  Space,
  SpaceEvent,
  Visibility,
} from '../core/model'
import { MAX_EVENTS, createPresetMode, normalizeMode, reduceRoom } from '../core/room'
import type { RoomSnapshot } from '../core/room'
import { safeValidateScreenSpec, safeValidateSpaceEvent } from '../core/schema'
import {
  createSeedEvents,
  createSeedSpace,
  createSeedSpec,
  DEFAULT_SPACE_ID,
  ME_ID,
} from '../data/seed'
import {
  clearCloudSession,
  compilePromptRequest,
  createSpaceRequest,
  getApiBaseUrl,
  issuePairingCodeRequest,
  joinSpaceRequest,
  resolveCloudSession,
  saveCloudSession,
} from '../transport/api'
import type { Intent } from '../ai/types'
import type { CloudSession, PairingInfo } from '../transport/api'
import { CloudTransport } from '../transport/cloud'
import { LocalTransport } from '../transport/local'
import type { Transport, TransportStatus } from '../transport/types'

const SNAPSHOT_VERSION = 1
const IS_DISPLAY =
  typeof window !== 'undefined' &&
  window.location.pathname.replace(/\/+$/, '').endsWith('/display')

export interface NoteOptions {
  priority: EventPriority
  visibility: Visibility
  wake?: boolean
}

export interface AiCandidate {
  spec: ScreenSpec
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
  cloud: CloudSession | null
  pairing: PairingInfo | null
  cloudBusy: boolean
  cloudError: string | null
  aiBusy: boolean
  aiError: string | null
  aiNotice: string | null
  aiCandidate: AiCandidate | null
  init: () => void
  sendNote: (text: string, options?: NoteOptions) => void
  setPresence: (memberId: string, presence: Presence, eta?: number) => void
  removeMember: (memberId: string) => void
  updateRules: (rules: RuleSet) => void
  compilePrompt: (prompt: string) => Promise<void>
  applyAiCandidate: () => void
  undoMode: () => void
  createCloudSpace: (name: string) => Promise<void>
  joinCloudSpace: (code: string) => Promise<void>
  refreshPairingCode: () => Promise<void>
  leaveCloud: () => void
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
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
  cloud: null,
  pairing: null,
  cloudBusy: false,
  cloudError: null,
  aiBusy: false,
  aiError: null,
  aiNotice: null,
  aiCandidate: null,

  init: () => {
    if (get().ready) return

    const now = Date.now()
    const session = resolveCloudSession()
    const cached = loadSnapshot(session?.spaceId ?? DEFAULT_SPACE_ID)
    const baseSpace = session
      ? { ...createSeedSpace(now), id: session.spaceId, name: '共享空间' }
      : createSeedSpace(now)

    const space = cached?.space ?? baseSpace
    const spec = cached?.spec ?? createSeedSpec(space)
    const mode = cached?.mode ?? createPresetMode(spec)
    const events = cached?.events ?? (session ? [] : createSeedEvents(now))
    const privateEvents = loadPrivateEvents(space.id)

    set({ space, spec, mode, events, privateEvents, ready: true, cloud: session })
    persist({ space, spec, mode, events })

    if (transport) return

    transport = session
      ? new CloudTransport({ token: session.token, baseUrl: getApiBaseUrl() })
      : new LocalTransport()

    transport.subscribeStatus((status) => {
      set({ status, online: status === 'online' })
    })

    transport.subscribeSnapshot((incoming) => {
      if (session && incoming.space.id !== session.spaceId) return

      const validation = safeValidateScreenSpec(incoming.spec)
      if (!validation.ok) return

      const next: RoomSnapshot = {
        space: incoming.space,
        spec: validation.spec,
        mode: normalizeMode(incoming.mode, validation.spec),
        events: incoming.events.filter((event) => safeValidateSpaceEvent(event)).slice(0, MAX_EVENTS),
      }

      set({
        space: next.space,
        spec: next.spec,
        mode: next.mode,
        events: next.events,
        aiCandidate: null,
      })
      persist(next)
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

    void transport.connect(space.id)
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
    const { cloud, spec, aiBusy } = get()

    if (!trimmed) {
      set({ aiError: '先写一句你想让屏显示什么', aiNotice: null })
      return
    }
    if (!cloud) {
      set({ aiError: 'AI 造屏需要先创建云端空间', aiNotice: null })
      return
    }
    if (aiBusy) return

    set({ aiBusy: true, aiError: null, aiNotice: null })
    try {
      const result = await compilePromptRequest(cloud, trimmed, spec ?? undefined)

      if (result.intent === 'action') {
        set({
          aiCandidate: null,
          aiNotice: result.message ?? '这是一条状态或动作，不生成新屏',
        })
        return
      }

      if (!result.spec) {
        set({ aiError: '模型没有返回可用的屏' })
        return
      }

      set({
        aiCandidate: {
          spec: result.spec,
          title: result.title ?? result.spec.meta.title,
          prompt: trimmed,
          intent: result.intent,
        },
        aiNotice: result.cached ? '命中 10 分钟内缓存' : null,
      })
    } catch (error) {
      set({ aiError: errorMessage(error) })
    } finally {
      set({ aiBusy: false })
    }
  },

  applyAiCandidate: () => {
    const { aiCandidate, space, spec, mode, events } = get()
    if (!aiCandidate || !space) return

    const currentSpec = spec ?? aiCandidate.spec
    const currentMode = mode ?? createPresetMode(currentSpec)
    const event: ModeEvent = {
      id: createId(),
      type: 'mode',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: {
        spec: aiCandidate.spec,
        title: aiCandidate.title,
        prompt: aiCandidate.prompt,
        source: 'ai',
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
      aiNotice: '已应用到屏端',
    })
    persist(next)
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
    clearCloudSession()
    window.location.assign('/')
  },
}))
