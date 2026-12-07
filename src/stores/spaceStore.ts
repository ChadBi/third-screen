import { create } from 'zustand'
import type { Presence, ScreenSpec, Space, SpaceEvent } from '../core/model'
import { MAX_EVENTS, reduceRoom } from '../core/room'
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
  createSpaceRequest,
  getApiBaseUrl,
  issuePairingCodeRequest,
  joinSpaceRequest,
  resolveCloudSession,
  saveCloudSession,
} from '../transport/api'
import type { CloudSession, PairingInfo } from '../transport/api'
import { CloudTransport } from '../transport/cloud'
import { LocalTransport } from '../transport/local'
import type { Transport, TransportStatus } from '../transport/types'

const SNAPSHOT_VERSION = 1

interface SpaceStore {
  space: Space | null
  spec: ScreenSpec | null
  events: SpaceEvent[]
  ready: boolean
  online: boolean
  status: TransportStatus
  cloud: CloudSession | null
  pairing: PairingInfo | null
  cloudBusy: boolean
  cloudError: string | null
  init: () => void
  sendNote: (text: string) => void
  setPresence: (memberId: string, presence: Presence) => void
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

    const parsed = JSON.parse(raw) as { version?: number } & RoomSnapshot
    if (parsed.version !== SNAPSHOT_VERSION) return null
    return { space: parsed.space, spec: parsed.spec, events: parsed.events }
  } catch {
    return null
  }
}

function persist(snapshot: RoomSnapshot): void {
  const payload = { version: SNAPSHOT_VERSION, ...snapshot }
  localStorage.setItem(storageKey(snapshot.space.id), JSON.stringify(payload))
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

export const useSpaceStore = create<SpaceStore>((set, get) => ({
  space: null,
  spec: null,
  events: [],
  ready: false,
  online: false,
  status: 'offline',
  cloud: null,
  pairing: null,
  cloudBusy: false,
  cloudError: null,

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
    const events = cached?.events ?? (session ? [] : createSeedEvents(now))

    set({ space, spec, events, ready: true, cloud: session })
    persist({ space, spec, events })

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
        events: incoming.events.filter((event) => safeValidateSpaceEvent(event)).slice(0, MAX_EVENTS),
      }

      set({ space: next.space, spec: next.spec, events: next.events })
      persist(next)
    })

    transport.subscribe((event) => {
      if (!safeValidateSpaceEvent(event)) return

      set((state) => {
        if (!state.space || !state.spec) return state

        const current: RoomSnapshot = {
          space: state.space,
          spec: state.spec,
          events: state.events,
        }
        const next = reduceRoom(current, event)
        if (next === current) return state

        persist(next)
        return { space: next.space, spec: next.spec, events: next.events }
      })
    })

    void transport.connect(space.id)
  },

  sendNote: (text) => {
    const trimmed = text.trim()
    const { space, events } = get()
    if (!trimmed || !space) return

    const spec = get().spec ?? createSeedSpec(space)
    const event: SpaceEvent = {
      id: createId(),
      type: 'message',
      authorId: ME_ID,
      createdAt: Date.now(),
      priority: 'normal',
      visibility: 'space',
      payload: { text: trimmed },
    }

    transport?.send(event)

    const current: RoomSnapshot = { space, spec, events }
    const next = reduceRoom(current, event)
    set({ spec: next.spec, events: next.events })
    persist(next)
  },

  setPresence: (memberId, presence) => {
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
      payload: { memberId, presence },
    }

    transport?.send(event)

    const current: RoomSnapshot = { space, spec, events }
    const next = reduceRoom(current, event)
    set({ space: next.space, spec: next.spec, events: next.events })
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
