import { create } from 'zustand'
import { describeNetworkType, resolveLowPower } from '../core/device'
import type { LowPowerDecision } from '../core/device'
import {
  probeCapabilities,
  readBattery,
  readViewport,
  watchBattery,
  watchNetwork,
  watchViewport,
} from '../platform/capabilities'
import type { BatteryInfo, RuntimeCapabilities } from '../platform/capabilities'

export type LowPowerPreference = 'auto' | 'on' | 'off'

const PREFERENCE_KEY = 'third-screen:low-power:v1'

function loadPreference(): LowPowerPreference {
  try {
    const raw = localStorage.getItem(PREFERENCE_KEY)
    if (raw === 'on' || raw === 'off' || raw === 'auto') return raw
  } catch {
    // 隐私模式下 localStorage 可能不可用，回退自动
  }
  return 'auto'
}

function savePreference(preference: LowPowerPreference): void {
  try {
    localStorage.setItem(PREFERENCE_KEY, preference)
  } catch {
    // 存不下就只在当前会话生效
  }
}

function decide(
  preference: LowPowerPreference,
  capabilities: RuntimeCapabilities,
  battery: BatteryInfo | null,
): LowPowerDecision {
  if (preference === 'on') return { lowPower: true, reasons: ['手动开启低配'] }
  if (preference === 'off') return { lowPower: false, reasons: [] }

  return resolveLowPower({
    deviceMemoryGb: capabilities.deviceMemoryGb,
    hardwareConcurrency: capabilities.hardwareConcurrency,
    saveData: capabilities.saveData,
    effectiveType: capabilities.effectiveType,
    batteryLevel: battery?.level,
    batteryCharging: battery?.charging,
  })
}

interface DeviceStore {
  preference: LowPowerPreference
  lowPower: boolean
  reasons: string[]
  capabilities: RuntimeCapabilities | null
  battery: BatteryInfo | null
  networkLabel: string
  ready: boolean
  init: () => void
  setPreference: (preference: LowPowerPreference) => void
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
      lowPower: decision.lowPower,
      reasons: decision.reasons,
      networkLabel: describeNetworkType(capabilities.effectiveType),
    })
  }

  return {
    preference: 'auto',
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
