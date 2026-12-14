/**
 * 夜间守护：显示端本机的时间窗与压暗状态机（纯函数）。
 *
 * 只回答两个问题：现在该不该压暗、压多暗。组件数据、布局与同步都不参与，
 * 屏端只在显示层叠一层遮罩，所以夜间设置不进空间快照，也不跨设备同步。
 */

import type { PerfTier } from './spec/types'

export type NightMode = 'dim' | 'dim-clock'

export interface NightSettings {
  enabled: boolean
  /** 生效起点，设备本地时间 `HH:mm`。 */
  start: string
  /** 生效终点，小于起点表示跨零点。 */
  end: string
  /** 压暗百分比，0–90；100 会变成看不清的黑屏，所以不给。 */
  dim: number
  mode: NightMode
  /** 防烧屏像素位移，默认关闭（D064）。 */
  pixelShift: boolean
}

export type NightPhase = 'off' | 'awake' | 'dimmed'

export const NIGHT_DIM_MAX = 90
/** 触摸唤醒后保持正常亮度的时间；到点无操作自动回到压暗。 */
export const NIGHT_WAKE_MS = 30_000
/** 像素位移的换位间隔；足够慢，不会被当成动画。 */
export const NIGHT_SHIFT_INTERVAL_MS = 5 * 60_000
/**
 * 位移只在这组整数像素令牌里轮换，不是自由坐标（D064）：
 * 目的是让 OLED 同一像素不长期承担同一条内容，而不是做位移动画。
 */
export const NIGHT_SHIFT_STEPS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 1],
  [2, 0],
  [0, 2],
]

export const DEFAULT_NIGHT_SETTINGS: NightSettings = {
  enabled: true,
  start: '22:00',
  end: '07:00',
  dim: 60,
  mode: 'dim',
  pixelShift: false,
}

const NIGHT_MODES: NightMode[] = ['dim', 'dim-clock']

/** 严格 `HH:mm`，不接受 `7:00` 这类浏览器之外的写法。 */
export function parseClockMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/**
 * 夜间时段按设备本地时间判断；起点大于终点即跨零点。
 * 起终点相同视为「没有时段」，宁可不压暗也不要整屏黑着。
 */
export function isNightWindow(now: number, start: string, end: string): boolean {
  const from = parseClockMinutes(start)
  const to = parseClockMinutes(end)
  if (from === null || to === null || from === to) return false

  const date = new Date(now)
  const minutes = date.getHours() * 60 + date.getMinutes()
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to
}

export function clampDim(dim: number): number {
  if (!Number.isFinite(dim)) return DEFAULT_NIGHT_SETTINGS.dim
  return Math.min(NIGHT_DIM_MAX, Math.max(0, Math.round(dim)))
}

/**
 * 状态机只有三个态：不在时段或关闭（off）、触摸唤醒中（awake）、压暗中（dimmed）。
 * `wakeUntil` 由调用方在触摸时写入，到点后自然回落到 dimmed，不需要轮询。
 */
export function nightPhase(settings: NightSettings, now: number, wakeUntil: number): NightPhase {
  if (!settings.enabled) return 'off'
  if (!isNightWindow(now, settings.start, settings.end)) return 'off'
  return now < wakeUntil ? 'awake' : 'dimmed'
}

/** 遮罩不透明度：只有压暗态才叠加，唤醒与关闭都是 0。 */
export function nightDimOpacity(settings: NightSettings, phase: NightPhase): number {
  return phase === 'dimmed' ? clampDim(settings.dim) / 100 : 0
}

/**
 * 压暗期间才做像素位移；唤醒时不动，避免触摸瞬间画面跳动。
 * 低端档直接不做（D064 与 D077：低端关动效、少唤醒合成层）。
 */
export function nightShift(
  settings: NightSettings,
  phase: NightPhase,
  tier: PerfTier,
  now: number,
): { x: number; y: number } | null {
  if (!settings.pixelShift) return null
  if (tier === 'low') return null
  if (phase !== 'dimmed') return null

  const index =
    Math.floor(now / NIGHT_SHIFT_INTERVAL_MS) % NIGHT_SHIFT_STEPS.length
  const step = NIGHT_SHIFT_STEPS[index < 0 ? index + NIGHT_SHIFT_STEPS.length : index]
  return { x: step[0], y: step[1] }
}

/** 设置面板里的一句话说明；跨零点要写出来，不然像是配错了。 */
export function describeNightWindow(settings: NightSettings): string {
  const from = parseClockMinutes(settings.start)
  const to = parseClockMinutes(settings.end)
  if (from === null || to === null) return '时段未设置'
  if (from === to) return '起止相同，暂不生效'
  return from > to ? `${settings.start}–次日 ${settings.end}` : `${settings.start}–${settings.end}`
}

/** 本地存储与旧数据都可能残缺，读回时逐字段兜底，不整块丢弃。 */
export function normalizeNightSettings(input: unknown): NightSettings {
  const record = (input ?? {}) as Partial<NightSettings>
  const pick = <K extends keyof NightSettings>(key: K, fallback: NightSettings[K]): NightSettings[K] => {
    const value = record[key]
    return value === undefined || value === null ? fallback : (value as NightSettings[K])
  }

  const start = pick('start', DEFAULT_NIGHT_SETTINGS.start)
  const end = pick('end', DEFAULT_NIGHT_SETTINGS.end)
  const mode = pick('mode', DEFAULT_NIGHT_SETTINGS.mode)
  const enabled = pick('enabled', DEFAULT_NIGHT_SETTINGS.enabled)
  const pixelShift = pick('pixelShift', DEFAULT_NIGHT_SETTINGS.pixelShift)

  return {
    enabled: typeof enabled === 'boolean' ? enabled : DEFAULT_NIGHT_SETTINGS.enabled,
    start: parseClockMinutes(start) === null ? DEFAULT_NIGHT_SETTINGS.start : start,
    end: parseClockMinutes(end) === null ? DEFAULT_NIGHT_SETTINGS.end : end,
    dim: clampDim(pick('dim', DEFAULT_NIGHT_SETTINGS.dim)),
    mode: NIGHT_MODES.includes(mode) ? mode : DEFAULT_NIGHT_SETTINGS.mode,
    pixelShift: typeof pixelShift === 'boolean' ? pixelShift : DEFAULT_NIGHT_SETTINGS.pixelShift,
  }
}

/** 极简时钟文案：只给人看"几点"，不引入日期与秒，减少夜间变动像素。 */
export function nightClockLabel(now: number): string {
  const date = new Date(now)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
