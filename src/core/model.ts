/**
 * v1 领域模型：保留给旧快照读取与迁移（双读单写）。
 * 新代码不要再依赖这里的四槽与组件类型，改用 `core/spec` 与组件注册表。
 */

import { THEME_IDS } from './theme/themes'

export const SPACE_TYPES = ['dorm', 'home', 'desk', 'shop', 'class'] as const
export type SpaceType = (typeof SPACE_TYPES)[number]

/** 主题不再是字面量联合，id 来自 `core/theme/themes` 注册表。 */
export const THEME_MODES: string[] = [...THEME_IDS]
export type ThemeMode = string

export interface ThemeTokens {
  mode: ThemeMode
  accent?: string
  fontScale: number
  density: 'low' | 'normal'
}

export const SLOTS = ['header', 'main', 'ticker', 'footer'] as const
export type Slot = (typeof SLOTS)[number]

/** 组件 id 由 manifest 注册表决定，这里不再是字面量联合。 */
export type WidgetType = string

export type Visibility = 'space' | 'present' | 'private'
export type WidgetPropValue = string | number | boolean

export interface Widget {
  id: string
  type: WidgetType
  slot: Slot
  props: Record<string, WidgetPropValue>
  visibility: Visibility
}

export interface ScreenSpec {
  version: '1.0'
  meta: {
    title: string
    tone: 'calm' | 'bright' | 'warm'
    refresh: number
  }
  theme: ThemeTokens
  slots: Record<Slot, Widget[]>
}

export type Presence = 'here' | 'away' | 'sleeping'

export interface Member {
  id: string
  name: string
  avatar?: string
  role: 'owner' | 'member' | 'guest'
  presence: Presence
  eta?: number
  sharePresence: boolean
  fairnessCredit: number
}

export interface RuleSet {
  quietStart: string
  quietEnd: string
  mainHoldMs: number
  tickerIntervalMs: number
}

export interface ScreenRef {
  id: string
  name: string
  orientation: 'portrait' | 'landscape'
}

export interface Space {
  id: string
  name: string
  type: SpaceType
  members: Member[]
  screens: ScreenRef[]
  rules: RuleSet
  theme: ThemeTokens
  createdAt: number
}

export interface Mode {
  id: string
  title: string
  prompt?: string
  spec: ScreenSpec
  source: 'preset' | 'ai' | 'manual'
  lifecycle: 'permanent' | 'scheduled' | 'ttl'
  version: number
  history: ScreenSpec[]
}

export type EventPriority = 'urgent' | 'normal' | 'ambient'

interface EventBase {
  id: string
  authorId: string
  createdAt: number
  priority: EventPriority
  visibility: Visibility
}

export interface MessageEvent extends EventBase {
  type: 'message'
  payload: {
    text: string
    /** 静默时段默认排队；勾选叫醒才允许突破。 */
    wake?: boolean
  }
}

export interface PresenceEvent extends EventBase {
  type: 'presence'
  payload: {
    memberId: string
    presence: Presence
    eta?: number
  }
}

export interface MemberEvent extends EventBase {
  type: 'member'
  payload: {
    memberId: string
    action: 'remove'
  }
}

export interface RulesEvent extends EventBase {
  type: 'rules'
  payload: {
    rules: RuleSet
  }
}

export interface ModeEvent extends EventBase {
  type: 'mode'
  payload: {
    spec: ScreenSpec
    title?: string
    prompt?: string
    source: 'ai' | 'manual'
  }
}

/** 投票只追加事件，计数由渲染层从事件实时汇总（与快层同一原则）。 */
export interface VoteEvent extends EventBase {
  type: 'vote'
  payload: {
    pollId: string
    choice: string
  }
}

/**
 * 清空空间数据：只清事件、投票与屏内容，保留成员与规则。
 * 携带新屏，保证所有端清空后落到同一块"今天"。
 */
export interface ResetEvent extends EventBase {
  type: 'reset'
  payload: {
    spec: ScreenSpec
  }
}

export type SpaceEvent =
  | MessageEvent
  | PresenceEvent
  | MemberEvent
  | RulesEvent
  | ModeEvent
  | VoteEvent
  | ResetEvent
