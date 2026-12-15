import { createContext, useContext } from 'react'
import { navigate } from './router'

export interface ControlNav {
  /** 统一出口：有未应用草稿时先弹确认，否则直接跳转。 */
  requestLeave: (path: string) => void
}

export const ControlNavContext = createContext<ControlNav>({
  requestLeave: (path: string) => navigate(path),
})

export function useControlNav(): ControlNav {
  return useContext(ControlNavContext)
}
