/**
 * 原生壳能力桥（Android App）。
 * 只有这里可以碰 Capacitor 注入的 `window.Capacitor`；组件与渲染层不判断平台。
 * 浏览器 PWA 下所有调用返回 null，由调用方走 Web 降级路径。
 */

export type NativePlatform = 'none' | 'capacitor'
export type KioskState = 'none' | 'pinned' | 'locked'
export type NativeOptionKey = 'keepAwake' | 'immersive' | 'kiosk' | 'autoStart'
/** granted 可直接录制；denied 可再弹一次系统对话框；blocked 只能去系统设置里改。 */
export type MicPermission = 'granted' | 'denied' | 'blocked'

export interface NativeShellState {
  platform: 'capacitor'
  appVersion: string
  appBuild: number
  keepAwake: boolean
  immersive: boolean
  kiosk: KioskState
  autoStart: boolean
  deviceOwner: boolean
  /** 渲染进程被系统回收并自动重建的累计次数（本机计数）。 */
  renderRecoveries: number
  lastRenderRecoveryAt: number
  lastRenderRecoveryCrashed: boolean
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
  nativePromise?: (
    pluginName: string,
    methodName: string,
    options?: Record<string, unknown>,
  ) => Promise<unknown>
}

const PLUGIN = 'ScreenShell'

/** 原生方法名与开关一一对应，避免在业务层拼字符串。 */
const OPTION_METHODS: Record<NativeOptionKey, string> = {
  keepAwake: 'setKeepAwake',
  immersive: 'setImmersiveFullscreen',
  kiosk: 'setKiosk',
  autoStart: 'setAutoStart',
}

function capacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null
  const bridge = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor
  return bridge ?? null
}

/** App 内为 true；浏览器 PWA 与测试环境为 false。 */
export function isNativeShell(): boolean {
  const bridge = capacitor()
  if (!bridge) return false
  if (typeof bridge.isNativePlatform === 'function') return bridge.isNativePlatform()
  return bridge.getPlatform?.() === 'android'
}

export function nativePlatform(): NativePlatform {
  return isNativeShell() ? 'capacitor' : 'none'
}

function toKioskState(value: unknown): KioskState {
  return value === 'pinned' || value === 'locked' ? value : 'none'
}

function toState(raw: unknown): NativeShellState | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>

  return {
    platform: 'capacitor',
    appVersion: typeof value.appVersion === 'string' ? value.appVersion : '',
    appBuild: typeof value.appBuild === 'number' ? value.appBuild : 0,
    keepAwake: value.keepAwake === true,
    immersive: value.immersive === true,
    kiosk: toKioskState(value.kiosk),
    autoStart: value.autoStart === true,
    deviceOwner: value.deviceOwner === true,
    renderRecoveries: typeof value.renderRecoveries === 'number' ? value.renderRecoveries : 0,
    lastRenderRecoveryAt:
      typeof value.lastRenderRecoveryAt === 'number' ? value.lastRenderRecoveryAt : 0,
    lastRenderRecoveryCrashed: value.lastRenderRecoveryCrashed === true,
  }
}

async function call(method: string, options?: Record<string, unknown>): Promise<unknown> {
  const bridge = capacitor()
  if (!bridge?.nativePromise) return null

  try {
    return await bridge.nativePromise(PLUGIN, method, options ?? {})
  } catch {
    // 插件缺失（旧壳）或调用被系统拒绝：按不可用处理，不影响本地渲染
    return null
  }
}

/** 读取壳状态；非 App 环境返回 null。 */
export async function readNativeShellState(): Promise<NativeShellState | null> {
  if (!isNativeShell()) return null
  return toState(await call('getState'))
}

/** 切换一个原生开关，返回切换后的真实状态（可能因系统限制未生效）。 */
export async function setNativeOption(
  key: NativeOptionKey,
  on: boolean,
): Promise<NativeShellState | null> {
  if (!isNativeShell()) return null
  return toState(await call(OPTION_METHODS[key], { on }))
}

/** 打开系统「应用详情」页，用于引导用户把 App 加入自启动白名单。 */
export async function openAutoStartSettings(): Promise<boolean> {
  if (!isNativeShell()) return false
  return (await call('openAutoStartSettings')) !== null
}

/** 原生返回的权限状态归一化；未知值一律按"还能再问一次"处理。 */
export function parseMicPermission(raw: unknown): MicPermission {
  const state = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).state : null
  if (state === 'granted') return 'granted'
  if (state === 'blocked') return 'blocked'
  return 'denied'
}

/**
 * 录制前申请录音权限。
 * App 内先过 Android 运行时权限；浏览器返回 granted，交回 getUserMedia 自己弹授权，
 * 这样 Web 端行为与权限失败提示保持不变。
 */
export async function ensureMicPermission(): Promise<MicPermission> {
  if (!isNativeShell()) return 'granted'
  const result = await call('ensureAudioPermission')
  // 旧壳没有这个方法：不阻断，交回 getUserMedia 走系统默认申请
  if (result === null) return 'granted'
  return parseMicPermission(result)
}

/** 打开系统「应用详情」页：录音权限被永久拒绝后，引导用户手动打开。 */
export async function openAppSettings(): Promise<boolean> {
  if (!isNativeShell()) return false
  return (await call('openAppSettings')) !== null
}
