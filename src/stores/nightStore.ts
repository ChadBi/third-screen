import { create } from 'zustand'
import { DEFAULT_NIGHT_SETTINGS, normalizeNightSettings } from '../core/night'
import type { NightSettings } from '../core/night'

/**
 * 夜间守护是显示端本机偏好：只进 localStorage，不进空间快照、不走传输，
 * 所以同一个空间的两块屏可以各自设各自的时间与暗度。
 */
const STORAGE_KEY = 'third-screen:night-mode:v1'

function load(): NightSettings {
  if (typeof localStorage === 'undefined') return DEFAULT_NIGHT_SETTINGS
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_NIGHT_SETTINGS
    return normalizeNightSettings(JSON.parse(raw) as unknown)
  } catch {
    // 隐私模式或旧数据损坏时用默认值，不要让屏起不来
    return DEFAULT_NIGHT_SETTINGS
  }
}

function save(settings: NightSettings): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // 存不下就只在当前会话生效
  }
}

interface NightStore {
  settings: NightSettings
  update: (patch: Partial<NightSettings>) => void
  reset: () => void
}

export const useNightStore = create<NightStore>((set, get) => ({
  settings: load(),

  update: (patch) => {
    const next = normalizeNightSettings({ ...get().settings, ...patch })
    save(next)
    set({ settings: next })
  },

  reset: () => {
    save(DEFAULT_NIGHT_SETTINGS)
    set({ settings: DEFAULT_NIGHT_SETTINGS })
  },
}))
