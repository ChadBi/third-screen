import { create } from 'zustand'
import { logEvent } from '../platform/logger'
import {
  isNativeShell,
  openAutoStartSettings,
  readNativeShellState,
  setNativeOption,
} from '../platform/native'
import type { NativeOptionKey, NativeShellState } from '../platform/native'

const RECOVERY_SEEN_KEY = 'third-screen:shell:render-recoveries'

/**
 * 渲染进程被回收时 Web 已经不在，只能在重建启动后按壳侧计数补一条本地事件，
 * 让屏端设置的「最近记录」能解释"刚才为什么黑了一下"。
 */
function noteRenderRecovery(state: NativeShellState): void {
  if (state.renderRecoveries <= 0) return
  try {
    const seen = Number.parseInt(localStorage.getItem(RECOVERY_SEEN_KEY) ?? '0', 10) || 0
    if (state.renderRecoveries <= seen) return
    logEvent(
      'shell',
      `渲染进程被系统回收后已自动恢复（累计 ${state.renderRecoveries} 次，最近 ${
        state.lastRenderRecoveryCrashed ? '崩溃' : '内存不足'
      }）`,
    )
    localStorage.setItem(RECOVERY_SEEN_KEY, String(state.renderRecoveries))
  } catch {
    // 本机存储不可用时放弃记录，不影响屏端渲染
  }
}

interface ShellStore {
  /** 是否运行在 Android App 壳内；浏览器 PWA 为 false。 */
  native: boolean
  state: NativeShellState | null
  busy: boolean
  notice: string | null
  init: () => Promise<void>
  toggle: (key: NativeOptionKey, on: boolean) => Promise<void>
  openBootSettings: () => Promise<void>
}

function messageOf(key: NativeOptionKey, next: NativeShellState): string | null {
  if (key === 'kiosk' && next.kiosk === 'none') {
    return next.deviceOwner
      ? '屏幕固定未生效，请重试'
      : '屏幕固定未生效：普通应用可能被系统拦下，需要专用设备模式（device owner）'
  }
  return null
}

export const useShellStore = create<ShellStore>((set, get) => ({
  native: isNativeShell(),
  state: null,
  busy: false,
  notice: null,

  init: async () => {
    if (!get().native || get().state) return
    const next = await readNativeShellState()
    if (next) noteRenderRecovery(next)
    set({ state: next })
  },

  toggle: async (key, on) => {
    if (!get().native || get().busy) return

    set({ busy: true, notice: null })
    const next = await setNativeOption(key, on)

    if (!next) {
      set({ busy: false, notice: '原生能力不可用，已保持当前设置' })
      return
    }

    set({ state: next, busy: false, notice: messageOf(key, next) })
  },

  openBootSettings: async () => {
    const opened = await openAutoStartSettings()
    if (!opened) set({ notice: '打不开系统设置，请手动在「设置 → 应用 → 自启动」里允许' })
  },
}))
