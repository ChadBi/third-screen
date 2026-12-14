import type { CSSProperties, ReactNode } from 'react'
import type { LayoutContext } from '../core/layout/resolve'
import {
  collectHiddenRefs,
  gridSpans,
  resolveBlockSize,
  resolveColumns,
  resolveGap,
} from '../core/layout/resolve'
import type { LayoutNode, LayoutRole, PerfTier, ScreenDoc, SpacingToken } from '../core/spec/types'
import { BlockHost } from './BlockHost'

interface LayoutRendererProps {
  doc: ScreenDoc
  width: number
  height?: number
  perfTier: PerfTier
  showPresent?: boolean
}

const ALIGN: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
}

const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
}

function space(token: SpacingToken): string {
  return `var(--space-${token})`
}

function gapStyle(token: SpacingToken): string {
  return `calc(${space(token)} * var(--density, 1))`
}

/** 布局树渲染：只消费布局令牌，不计算坐标，也不写任意 px。 */
export function LayoutRenderer({ doc, width, height, perfTier, showPresent = false }: LayoutRendererProps) {
  const ctx: LayoutContext = { width, height, perfTier }
  const hidden = collectHiddenRefs(doc.layout, ctx)
  const blocks = new Map(doc.blocks.map((block) => [block.id, block]))

  const renderNode = (
    node: LayoutNode,
    key: string,
    role: LayoutRole | null,
    parentDirection: 'row' | 'column' | null,
  ): ReactNode => {
    switch (node.type) {
      case 'region':
        return (
          <section key={key} className="lr-region" data-role={node.role}>
            {node.children.map((child, index) =>
              renderNode(child, `${key}-${index}`, node.role, null),
            )}
          </section>
        )

      case 'stack': {
        const gap = resolveGap(node, ctx)
        const style: CSSProperties = {
          gap: gapStyle(gap),
          ...(node.padding ? { padding: gapStyle(node.padding) } : {}),
          ...(node.align ? { alignItems: ALIGN[node.align] } : {}),
          ...(node.justify ? { justifyContent: JUSTIFY[node.justify] } : {}),
        }
        return (
          <div
            key={key}
            className="lr-stack"
            data-direction={node.direction}
            data-gap={gap}
            style={style}
          >
            {node.children.map((child, index) =>
              renderNode(child, `${key}-${index}`, role, node.direction),
            )}
          </div>
        )
      }

      case 'grid': {
        const columns = resolveColumns(node, ctx)
        const gap = resolveGap(node, ctx)
        const spans = gridSpans(columns, node.children.length)
        return (
          <div
            key={key}
            className="lr-grid"
            data-columns={columns}
            data-gap={gap}
            style={{
              gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
              gap: gapStyle(gap),
            }}
          >
            {node.children.map((child, index) => {
              const rendered = renderNode(child, `${key}-${index}`, role, 'row')
              if (rendered === null) return null
              return (
                <div key={`${key}-cell-${index}`} className="lr-grid-cell" style={{ gridColumn: `span ${spans[index]}` }}>
                  {rendered}
                </div>
              )
            })}
          </div>
        )
      }

      case 'block': {
        const block = blocks.get(node.ref)
        if (!block || hidden.has(node.ref)) return null
        if (block.visibility === 'private') return null
        if (block.visibility === 'present' && !showPresent) return null

        const size = resolveBlockSize(node, ctx) ?? block.size
        return (
          <BlockHost
            key={key}
            block={block}
            role={role ?? 'main'}
            size={size}
            minHeight={node.minHeight}
          />
        )
      }

      case 'spacer': {
        const dimension =
          parentDirection === 'row'
            ? { width: space(node.size) }
            : { height: space(node.size) }
        return (
          <div
            key={key}
            className="lr-spacer"
            aria-hidden="true"
            style={{ ...dimension, flex: '0 0 auto' }}
          />
        )
      }
    }
  }

  return <div className="lr-root">{renderNode(doc.layout, 'root', null, null)}</div>
}
