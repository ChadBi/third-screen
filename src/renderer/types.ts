import type { LayoutRole, SizeClass, WidgetProps } from '../core/spec/types'

/** 组件 renderer 的统一入参；组件不直接读全局 store，也不自己 fetch。 */
export interface BlockProps {
  blockId: string
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
}
