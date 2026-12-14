import { create } from 'zustand'
import { describeNetworkType, describePerfTier, resolvePerfTier } from '../core/device'
import type { PerfTier } from '../core/spec/types'
import {
  probeCapabilities,
  readBattery,
  readViewport,
  watchBattery,
  watchNetwork,
  watchViewport,
} from '../platform/capabilities'
import type { BatteryInfo, RuntimeCapabilities } from '../platform/capabilities'

/** 自动判定之外，允许用户把档位钉死在高 / 中 / 低。 */
export type PerfPreference = 'auto' | 'high' | 'mid' | 'low'

const PREFERENCE_KEY = 'third-screen:perf-tier:v1'
/** 兼容 v1 的开关式偏好：on → low，off → high。 */
const LEGACY_KEY = 'third-screen:low-power:v1'

function loadPreference(): PerfPreference {
  try {
    const raw = localStorage.getItem(PREFERENCE_KEY)
    if (raw === 'auto' || raw === 'high' || raw === 'mid' || raw === 'low') return raw
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy === 'on') return 'low'
    if (legacy === 'off') return 'high'
  } catch {
    // 隐私模式下 localStorage 可能不可用，回退自动
  }
  return 'auto'
}

function savePreference(preference: PerfPreference): void {
  try {
    localStorage.setItem(PREFERENCE_KEY, preference)
  } catch {
    // 存不下就只在当前会话生效
  }
}

interface Decision {
  tier: PerfTier
  reasons: string[]
}

function decide(
  preference: PerfPreference,
  capabilities: RuntimeCapabilities,
  battery: BatteryInfo | null,
): Decision {
  if (preference !== 'auto') {
    return { tier: preference, reasons: [`手动指定：${describePerfTier(preference)}`] }
  }

  return resolvePerfTier({
    deviceMemoryGb: capabilities.deviceMemoryGb,
    hardwareConcurrency: capabilities.hardwareConcurrency,
    saveData: capabilities.saveData,
    effectiveType: capabilities.effectiveType,
    batteryLevel: battery?.level,
    batteryCharging: battery?.charging,
  })
}

interface DeviceStore {
  preference: PerfPreference
  tier: PerfTier
  /** 旧调用方仍看这个布尔值；等价于 tier === 'low'。 */
  lowPower: boolean
  reasons: string[]
  capabilities: RuntimeCapabilities | null
  battery: BatteryInfo | null
  networkLabel: string
  ready: boolean
  init: () => void
  setPreference: (preference: PerfPreference) => void
  refresh: () => void
}

let initialized = false

export const useDeviceStore = create<DeviceStore>((set, get) => {
  const apply = (next?: { capabilities?: RuntimeCapabilities; battery?: BatteryInfo | null }) => {
    const capabilities = next?.capabilities ?? get().capabilities
    if (!capabilities) return
    const battery = next?.battery !== undefined ? next.battery : get().battery
    const decision = decide(get().preference, capabilities, battery)

    set({
      capabilities,
      battery,
      tier: decision.tier,
      lowPower: decision.tier === 'low',
      reasons: decision.reasons,
      networkLabel: describeNetworkType(capabilities.effectiveType),
    })
  }

  return {
    preference: 'auto',
    tier: 'high',
    lowPower: false,
    reasons: [],
    capabilities: null,
    battery: null,
    networkLabel: '未知',
    ready: false,

    init: () => {
      if (initialized) return
      initialized = true

      set({ preference: loadPreference(), capabilities: probeCapabilities(), ready: true })
      apply()

      void readBattery().then((battery) => apply({ battery }))

      watchBattery((battery) => apply({ battery }))

      watchNetwork(() => {
        apply({ capabilities: probeCapabilities() })
      })

      watchViewport(() => {
        const viewport = readViewport()
        const current = get().capabilities
        if (!current) return
        apply({ capabilities: { ...current, viewport } })
      })
    },

    setPreference: (preference) => {
      savePreference(preference)
      set({ preference })
      apply()
    },

    refresh: () => {
      apply({ capabilities: probeCapabilities() })
      void readBattery().then((battery) => apply({ battery }))
    },
  }
})
