import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import type { BoardFeedItem } from '../core/board'
import type { PerfTier } from '../core/spec/types'
import { useClockNow } from './clock-source'

/**
 * 组件运行时上下文：组件不直接读 spaceStore / 不定时器，
 * 时间、性能档、feed 与静默状态都由 DisplayShell 注入（见 D048）。
 */
export interface WidgetRuntime {
  now: number
  perfTier: PerfTier
  mode: 'display' | 'control'
  canWrite: boolean
  feed: BoardFeedItem[]
  silent: boolean
  urgentCount: number
  /** 用于本机组件状态（如计时器）按屏隔离；缺省时按 local 处理。 */
  screenId?: string
}

const FALLBACK: WidgetRuntime = {
  now: Date.now(),
  perfTier: 'high',
  mode: 'control',
  canWrite: true,
  feed: [],
  silent: false,
  urgentCount: 0,
}

const RuntimeContext = createContext<WidgetRuntime | null>(null)

export function WidgetRuntimeProvider({
  runtime,
  children,
}: {
  runtime: WidgetRuntime
  children: ReactNode
}) {
  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>
}

export function useWidgetRuntime(): WidgetRuntime {
  return useContext(RuntimeContext) ?? FALLBACK
}

/** 有 runtime 时跟随上层分钟时钟；独立渲染时自订阅中央时钟。 */
export function useRuntimeNow(): number {
  const runtime = useContext(RuntimeContext)
  const live = useClockNow()
  return runtime?.now ?? live
}
