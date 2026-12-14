import { create } from 'zustand'
import {
  isNativeShell,
  openAutoStartSettings,
  readNativeShellState,
  setNativeOption,
} from '../platform/native'
import type { NativeOptionKey, NativeShellState } from '../platform/native'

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
    set({ state: await readNativeShellState() })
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
