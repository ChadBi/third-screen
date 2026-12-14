/**
 * V2 文档模型：一块屏 = 一份 ScreenDoc。
 * 只放纯类型，不依赖 React / DOM / 网络，Worker 与前端共享。
 */

export type Visibility = 'space' | 'present' | 'private'

/** 组件视觉尺寸档；由布局引擎校验，组件自行决定如何映射到字号。 */
export type SizeClass = 'sm' | 'md' | 'lg' | 'hero'

export type Density = 'compact' | 'comfortable' | 'spacious'

/** 布局角色；四槽只是 classic 预设里的一种用法，不再是全局契约。 */
export type LayoutRole = 'header' | 'main' | 'aside' | 'ticker' | 'footer'

export type SpacingToken = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl'

export type PerfTier = 'high' | 'mid' | 'low'

/** props 只允许平坦的标量，禁止 class / style / html 这类逃逸字段。 */
export type PropValue = string | number | boolean

export type WidgetProps = Record<string, PropValue>

export interface ResponsiveRules {
  sm?: { columns?: number; gap?: SpacingToken; hide?: string[]; size?: SizeClass }
  md?: { columns?: number; gap?: SpacingToken; hide?: string[]; size?: SizeClass }
  lg?: { columns?: number; gap?: SpacingToken; hide?: string[]; size?: SizeClass }
  landscape?: { columns?: number; gap?: SpacingToken; hide?: string[] }
  /** 低配降级：减列、隐藏次要块、关闭动画。 */
  lowTier?: { columns?: number; hide?: string[]; static?: boolean }
}

export interface StackNode {
  type: 'stack'
  direction: 'row' | 'column'
  gap?: SpacingToken
  padding?: SpacingToken
  align?: 'start' | 'center' | 'end' | 'stretch'
  justify?: 'start' | 'center' | 'end' | 'between'
  children: LayoutNode[]
  responsive?: ResponsiveRules
}

export interface GridNode {
  type: 'grid'
  /** 1–6 列；渲染时换算到 12 列栅格，避免出现 1/5 这类无法整除的轨道。 */
  columns: number
  rows?: number
  gap?: SpacingToken
  children: LayoutNode[]
  responsive?: ResponsiveRules
}

export interface RegionNode {
  type: 'region'
  role: LayoutRole
  children: LayoutNode[]
  responsive?: ResponsiveRules
}

export interface BlockNode {
  type: 'block'
  ref: string
  size?: SizeClass
  minHeight?: 'auto' | 'sm' | 'md' | 'lg'
}

export interface SpacerNode {
  type: 'spacer'
  size: SpacingToken
}

export type LayoutNode = StackNode | GridNode | RegionNode | BlockNode | SpacerNode

export interface DataBinding {
  source: string
  params?: WidgetProps
}

export interface BlockInstance {
  id: string
  widget: string
  widgetVersion: number
  props: WidgetProps
  binding?: DataBinding
  visibility: Visibility
  size?: SizeClass
}

export interface ThemeRef {
  id: string
  /** 强调色覆盖；必须是 6 位十六进制，且与主题背景 ≥ 4.5:1。 */
  accent?: string
}

export type DocSource = 'preset' | 'ai' | 'manual' | 'migrated'

export interface ScreenDoc {
  version: '2.0'
  id: string
  title: string
  theme: ThemeRef
  density: Density
  fontScale: number
  layout: LayoutNode
  blocks: BlockInstance[]
  meta: {
    source: DocSource
    createdAt: number
    updatedAt: number
  }
}

export const DEFAULT_THEME_ID = 'dorm-night'
export const DEFAULT_DENSITY: Density = 'comfortable'
export const DEFAULT_FONT_SCALE = 1
