import { create } from 'zustand'
import { initialJoinState, joinReducer, resolveDisplayAccess } from '../core/display/join'
import type { JoinState, StoredDisplayMode } from '../core/display/join'
import {
  loadDisplayMode,
  readJoinCodeFromUrl,
  reloadDisplay,
  saveDisplayMode,
  stripJoinCodeFromUrl,
} from '../platform/display-entry'
import { isNativeShell } from '../platform/native'
import {
  SpaceApiError,
  clearCloudSession,
  joinSpaceRequest,
  probeSpaceRequest,
  resolveCloudSession,
  saveCloudSession,
} from '../transport/api'
import type { CloudSession, LinkProbe } from '../transport/api'

export type DisplayScreen = 'welcome' | 'join' | 'runtime'
export type DisplayLink = 'unknown' | 'checking' | LinkProbe

interface DisplayStore {
  ready: boolean
  native: boolean
  /** 启动入口：首次选择 / 加入表单 / 正常显示。 */
  screen: DisplayScreen
  runtimeMode: StoredDisplayMode
  /** 本机曾加入空间但令牌已丢失，选择页要给出解释。 */
  lostSession: boolean
  session: CloudSession | null
  join: JoinState
  link: DisplayLink
  joinOpen: boolean
  init: () => void
  chooseSingle: () => void
  beginJoin: () => void
  backToWelcome: () => void
  openJoin: () => void
  closeJoin: () => void
  setCode: (code: string) => void
  submit: () => Promise<void>
  retry: () => Promise<void>
  leave: () => void
  probe: () => Promise<void>
}

type StoreSet = (partial: Partial<DisplayStore>) => void

/** 提交与重试共用：令牌落盘后重载，让 spaceStore 用新会话重新建连。 */
async function requestJoin(set: StoreSet, submitting: JoinState): Promise<void> {
  set({ join: submitting })

  try {
    const session = await joinSpaceRequest(submitting.code)
    saveCloudSession(session)
    saveDisplayMode('joined')
    set({
      join: joinReducer(submitting, { type: 'joined', spaceId: session.spaceId }),
      session,
      screen: 'runtime',
      runtimeMode: 'joined',
      lostSession: false,
      joinOpen: false,
      link: 'ok',
    })
    reloadDisplay()
  } catch (error) {
    const reason = error instanceof SpaceApiError ? error.reason : 'server'
    set({ join: joinReducer(submitting, { type: 'failed', reason }) })
  }
}

export const useDisplayStore = create<DisplayStore>((set, get) => ({
  ready: false,
  native: false,
  screen: 'welcome',
  runtimeMode: 'single',
  lostSession: false,
  session: null,
  join: initialJoinState(),
  link: 'unknown',
  joinOpen: false,

  init: () => {
    if (get().ready) return

    const native = isNativeShell()
    const session = resolveCloudSession()
    const access = resolveDisplayAccess({
      native,
      storedMode: loadDisplayMode(),
      hasSession: Boolean(session),
      code: readJoinCodeFromUrl(),
    })

    if (access.kind === 'runtime') {
      if (access.mode === 'joined' && session) saveDisplayMode('joined')
      set({
        ready: true,
        native,
        session,
        screen: 'runtime',
        runtimeMode: access.mode,
        lostSession: false,
      })
      if (session) void get().probe()
      return
    }

    if (access.kind === 'join') {
      set({
        ready: true,
        native,
        session: null,
        screen: 'join',
        runtimeMode: 'single',
        lostSession: false,
        join: initialJoinState(access.code),
      })
      void get().submit()
      return
    }

    set({
      ready: true,
      native,
      session: null,
      screen: 'welcome',
      runtimeMode: 'single',
      lostSession: access.reason === 'session-lost',
    })
  },

  chooseSingle: () => {
    saveDisplayMode('single')
    stripJoinCodeFromUrl()
    set({
      screen: 'runtime',
      runtimeMode: 'single',
      session: null,
      lostSession: false,
      join: initialJoinState(),
      joinOpen: false,
      link: 'unknown',
    })
  },

  beginJoin: () => {
    set({ screen: 'join', join: initialJoinState() })
  },

  backToWelcome: () => {
    if (get().join.phase === 'submitting') return
    set({ screen: 'welcome', join: initialJoinState() })
  },

  openJoin: () => {
    set({ joinOpen: true, join: initialJoinState() })
  },

  closeJoin: () => {
    if (get().join.phase === 'submitting') return
    set({ joinOpen: false, join: initialJoinState() })
  },

  setCode: (code) => {
    set({ join: joinReducer(get().join, { type: 'code', code }) })
  },

  submit: async () => {
    const submitting = joinReducer(get().join, { type: 'submit' })
    if (submitting.phase !== 'submitting') {
      set({ join: submitting })
      return
    }
    await requestJoin(set, submitting)
  },

  retry: async () => {
    const submitting = joinReducer(get().join, { type: 'retry' })
    if (submitting.phase !== 'submitting') return
    await requestJoin(set, submitting)
  },

  leave: () => {
    clearCloudSession()
    saveDisplayMode('single')
    reloadDisplay()
  },

  probe: async () => {
    const session = get().session
    if (!session) return

    set({ link: 'checking' })
    const result = await probeSpaceRequest(session)
    set({ link: result })
  },
}))
