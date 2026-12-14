import type { Slot } from '../core/model'
import { SLOTS } from '../core/model'
import type { LayoutRole } from '../core/spec/types'

/** 旧组件的视觉仍按四槽字号设计，这里把任意角色收敛到最接近的槽。 */
export function slotOf(role: LayoutRole): Slot {
  return (SLOTS as readonly string[]).includes(role) ? (role as Slot) : 'main'
}
