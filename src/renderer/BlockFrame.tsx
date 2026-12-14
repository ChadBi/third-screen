import type { ReactNode } from 'react'
import type { BlockInstance, SizeClass } from '../core/spec/types'

interface BlockFrameProps {
  block: BlockInstance
  size?: SizeClass
  minHeight?: 'auto' | 'sm' | 'md' | 'lg'
  children: ReactNode
}

/** 组件外壳：只负责尺寸档、最小高度与可见性标记，不写任何视觉细节。 */
export function BlockFrame({ block, size, minHeight = 'auto', children }: BlockFrameProps) {
  return (
    <div
      className="lr-block"
      data-widget={block.widget}
      data-size={size ?? 'md'}
      data-min-height={minHeight}
      data-visibility={block.visibility}
    >
      {children}
    </div>
  )
}
