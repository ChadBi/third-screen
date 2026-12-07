import { create } from 'zustand'
import type { Presence, ScreenSpec, Space, SpaceEvent } from '../core/model'
import {
  createSeedEvents,
  createSeedSpace,
  createSeedSpec,
  DEFAULT_SPACE_ID,
  ME_ID,
} from '../data/seed'
import { LocalTransport } from '../transport/local'
import type { Transport } from '../transport/types'

const SNAPSHOT_VERSION = 1
const STORAGE_KEY = `third-screen:snapshot:v${SNAPSHOT_VERSION}:${DEFAULT_SPACE_ID}`
const MAX_EVENTS = 50

interface Snapshot {
  version: number
  space: Space
  spec: ScreenSpec
  events: SpaceEvent[]
}

interface SpaceStore {
  space: Space | null
  spec: ScreenSpec | null
  events: SpaceEvent[]
  ready: boolean
  online: boolean
  init: () => void
  sendNote: (text: string) => void
  setPresence: (memberId: string, presence: Presence) => void
}

let transport: Transport | null = null

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `e-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function loadSnapshot(): Snapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null

    const parsed = JSON.parse(raw) as Snapshot
    if (parsed.version !== SNAPSHOT_VERSION) return null
    return parsed
  } catch {
    return null
  }
}

function persist(state: { space: Space | null; spec: ScreenSpec | null; events: SpaceEvent[] }): void {
  if (!state.space || !state.spec) return

  const snapshot: Snapshot = {
    version: SNAPSHOT_VERSION,
    space: state.space,
    spec: state.spec,
    events: state.events,
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
}

function applyEvent(space: Space, event: SpaceEvent): Space {
  if (event.type !== 'presence') return space

  return {
    ...space,
    members: space.members.map((member) =>
      member.id === event.payload.memberId
        ? { ...member, presence: event.payload.presence, eta: event.payload.eta }
        : member,
    ),
  }
}

/** 最新留言上屏：写到 ticker 槽，最多 24 字，避免撑破布局。 */
function applyMessageToSpec(spec: ScreenSpec, text: string): ScreenSpec {
  const ticker = spec.slots.ticker
  const index = ticker.findIndex((widget) => widget.type === 'note')
  const nextText = text.slice(0, 24)

  if (index === -1) {
    return {
      ...spec,
      slots: {
        ...spec.slots,
        ticker: [
          ...ticker,
          {
            id: `w-live-${Date.now()}`,
            type: 'note',
            slot: 'ticker',
            props: { text: nextText },
            visibility: 'space',
          },
        ],
      },
    }
  }

  return {
    ...spec,
    slots: {
      ...spec.slots,
      ticker: ticker.map((widget, current) =>
        current === index ? { ...widget, props: { ...widget.props, text: nextText } } : widget,
      ),
    },
  }
}

export const useSpaceStore = create<SpaceStore>((set, get) => ({
  space: null,
  spec: null,
  events: [],
  ready: false,
  online: false,

  init: () => {
    if (get().ready) return

    const snapshot = loadSnapshot()
    const now = Date.now()
    const space = snapshot?.space ?? createSeedSpace(now)
    const spec = snapshot?.spec ?? createSeedSpec(space)
    const events = snapshot?.events ?? createSeedEvents(now)

    set({ space, spec, events, ready: true })
    persist({ space, spec, events })

    if (transport) return

    transport = new LocalTransport()
    transport.subscribe((event) => {
      set((state) => {
        if (!state.space || !state.spec) return state

        const nextSpace = applyEvent(state.space, event)
        const nextSpec =
          event.type === 'message' ? applyMessageToSpec(state.spec, event.payload.text) : state.spec
        const nextEvents = [event, ...state.events].slice(0, MAX_EVENTS)
        persist({ space: nextSpace, spec: nextSpec, events: nextEvents })

        return { space: nextSpace, spec: nextSpec, events: nextEvents }
      })
    })

    void transport.connect(space.id).then(() => {
      set({ online: transport?.status() === 'online' })
    })
  },

  sendNote: (text) => {
    const trimmed = text.trim()
    const { space, spec, events } = get()
    if (!trimmed || !space) return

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
    const nextEvents = [event, ...events].slice(0, MAX_EVENTS)
    const nextSpec = applyMessageToSpec(spec ?? createSeedSpec(space), trimmed)
    set({ spec: nextSpec, events: nextEvents })
    persist({ space, spec: nextSpec, events: nextEvents })
  },

  setPresence: (memberId, presence) => {
    const { space, spec, events } = get()
    if (!space) return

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
    const nextSpace = applyEvent(space, event)
    set({ space: nextSpace })
    persist({ space: nextSpace, spec, events })
  },
}))
