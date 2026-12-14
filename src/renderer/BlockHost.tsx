import { Suspense } from 'react'
import { ErrorBoundary } from '../app/ErrorBoundary'
import type { BlockInstance, LayoutRole, SizeClass } from '../core/spec/types'
import { manifestById } from '../core/widgets/manifests'
import { WIDGET_RENDERERS } from '../widgets/registry'
import { BlockFrame } from './BlockFrame'

interface BlockHostProps {
  block: BlockInstance
  role: LayoutRole
  size?: SizeClass
  minHeight?: 'auto' | 'sm' | 'md' | 'lg'
}

function Placeholder({ text }: { text: string }) {
  return (
    <div
      className="flex h-full w-full items-center justify-center rounded-2xl border border-dashed border-[var(--muted)] px-[2vw] text-center text-[var(--muted)] opacity-60"
      style={{ fontSize: 'calc(2.4 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </div>
  )
}

/**
 * 分发只查注册表：未知组件渲染占位，单块异常不拖垮整屏。
 * 新组件不需要改这里。
 */
export function BlockHost({ block, role, size, minHeight }: BlockHostProps) {
  const Renderer = WIDGET_RENDERERS[block.widget]
  const manifest = manifestById(block.widget)

  if (!Renderer) {
    return (
      <BlockFrame block={block} size={size} minHeight={minHeight}>
        <Placeholder text={manifest ? `${manifest.title} · 暂不支持` : '暂不支持该组件'} />
      </BlockFrame>
    )
  }

  return (
    <BlockFrame block={block} size={size} minHeight={minHeight}>
      <ErrorBoundary
        scope={`block:${block.id}`}
        fallback={() => <Placeholder text="该组件暂时不可用" />}
      >
        <Suspense fallback={<Placeholder text="正在加载" />}>
          <Renderer blockId={block.id} props={block.props} size={size} role={role} />
        </Suspense>
      </ErrorBoundary>
    </BlockFrame>
  )
}
