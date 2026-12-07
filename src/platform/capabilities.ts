/**
 * 浏览器能力探测。
 * 只在这里碰 `navigator`；判断逻辑放 `core/device.ts`。
 */

export interface RuntimeCapabilities {
  wakeLock: boolean
  broadcastChannel: boolean
  serviceWorker: boolean
  webRTC: boolean
  deviceMemoryGb?: number
  hardwareConcurrency?: number
  saveData: boolean
  effectiveType?: string
  viewport: { width: number; height: number }
}

export interface BatteryInfo {
  level: number
  charging: boolean
}

interface NetworkInformationLike {
  effectiveType?: string
  saveData?: boolean
  addEventListener?: (type: string, listener: () => void) => void
  removeEventListener?: (type: string, listener: () => void) => void
}

interface BatteryManagerLike {
  level: number
  charging: boolean
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
}

interface NavigatorWithHints extends Navigator {
  deviceMemory?: number
  connection?: NetworkInformationLike
  getBattery?: () => Promise<BatteryManagerLike>
}

function nav(): NavigatorWithHints | null {
  return typeof navigator === 'undefined' ? null : (navigator as NavigatorWithHints)
}

export function readViewport(): { width: number; height: number } {
  if (typeof window === 'undefined') return { width: 0, height: 0 }
  return { width: window.innerWidth, height: window.innerHeight }
}

export function probeCapabilities(): RuntimeCapabilities {
  const current = nav()
  const connection = current?.connection

  return {
    wakeLock: typeof current?.wakeLock !== 'undefined',
    broadcastChannel: typeof BroadcastChannel !== 'undefined',
    serviceWorker:
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    webRTC: typeof RTCPeerConnection !== 'undefined',
    deviceMemoryGb: current?.deviceMemory,
    hardwareConcurrency: current?.hardwareConcurrency,
    saveData: connection?.saveData === true,
    effectiveType: connection?.effectiveType,
    viewport: readViewport(),
  }
}

export function watchNetwork(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined

  const connection = nav()?.connection
  window.addEventListener('online', handler)
  window.addEventListener('offline', handler)
  connection?.addEventListener?.('change', handler)

  return () => {
    window.removeEventListener('online', handler)
    window.removeEventListener('offline', handler)
    connection?.removeEventListener?.('change', handler)
  }
}

export function watchViewport(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener('resize', handler)
  window.addEventListener('orientationchange', handler)

  return () => {
    window.removeEventListener('resize', handler)
    window.removeEventListener('orientationchange', handler)
  }
}

export async function readBattery(): Promise<BatteryInfo | null> {
  const getBattery = nav()?.getBattery
  if (typeof getBattery !== 'function') return null

  try {
    const battery = await getBattery.call(nav())
    return { level: battery.level, charging: battery.charging }
  } catch {
    return null
  }
}

/** 订阅电量变化；不支持时返回空清理函数。 */
export function watchBattery(handler: (info: BatteryInfo | null) => void): () => void {
  const getBattery = nav()?.getBattery
  if (typeof getBattery !== 'function') {
    handler(null)
    return () => undefined
  }

  let manager: BatteryManagerLike | null = null
  let disposed = false

  const report = () => {
    if (!manager || disposed) return
    handler({ level: manager.level, charging: manager.charging })
  }

  void getBattery
    .call(nav())
    .then((battery) => {
      if (disposed) return
      manager = battery
      report()
      battery.addEventListener('levelchange', report)
      battery.addEventListener('chargingchange', report)
    })
    .catch(() => handler(null))

  return () => {
    disposed = true
    manager?.removeEventListener('levelchange', report)
    manager?.removeEventListener('chargingchange', report)
    manager = null
  }
}
