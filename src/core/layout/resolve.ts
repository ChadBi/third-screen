import type {
  GridNode,
  LayoutNode,
  PerfTier,
  ResponsiveRules,
  SizeClass,
  SpacingToken,
  StackNode,
} from '../spec/types'

export type Breakpoint = 'base' | 'sm' | 'md' | 'lg'

/** 断点按容器宽度算，不按视口：同一块屏嵌在预览框里也要正确收缩。 */
export function breakpointFor(width: number): Breakpoint {
  if (width >= 1024) return 'lg'
  if (width >= 720) return 'md'
  if (width >= 420) return 'sm'
  return 'base'
}

export interface LayoutContext {
  width: number
  height?: number
  perfTier: PerfTier
}

const BREAKPOINT_ORDER: Array<'sm' | 'md' | 'lg'> = ['sm', 'md', 'lg']

function activeBreakpoints(breakpoint: Breakpoint): Array<'sm' | 'md' | 'lg'> {
  if (breakpoint === 'base') return []
  const limit = BREAKPOINT_ORDER.indexOf(breakpoint)
  return BREAKPOINT_ORDER.slice(0, limit + 1)
}

function isLandscape(ctx: LayoutContext): boolean {
  return ctx.height !== undefined && ctx.width > ctx.height
}

function isLow(ctx: LayoutContext): boolean {
  return ctx.perfTier === 'low'
}

/** 12 列口径：grid 的 1–6 列换算成可整除的 12 列跨距。 */
export const GRID_COLUMNS = 12

export function gridSpans(columns: number, count = columns): number[] {
  const safe = Math.min(6, Math.max(1, Math.round(columns)))
  const base = Math.floor(GRID_COLUMNS / safe)
  const remainder = GRID_COLUMNS % safe

  return Array.from({ length: Math.max(1, count) }, (_, index) => {
    const track = index % safe
    return base + (track < remainder ? 1 : 0)
  })
}

export function resolveColumns(node: GridNode, ctx: LayoutContext): number {
  let columns = node.columns

  for (const key of activeBreakpoints(breakpointFor(ctx.width))) {
    const override = node.responsive?.[key]?.columns
    if (override) columns = override
  }

  if (isLandscape(ctx) && node.responsive?.landscape?.columns) {
    columns = node.responsive.landscape.columns
  }

  if (isLow(ctx)) {
    columns = node.responsive?.lowTier?.columns ?? 1
  }

  return Math.min(6, Math.max(1, columns))
}

export function resolveGap(node: StackNode | GridNode, ctx: LayoutContext): SpacingToken {
  let gap: SpacingToken = node.gap ?? 'md'

  for (const key of activeBreakpoints(breakpointFor(ctx.width))) {
    const override = node.responsive?.[key]?.gap
    if (override) gap = override
  }

  if (isLandscape(ctx) && node.responsive?.landscape?.gap) {
    gap = node.responsive.landscape.gap
  }

  return gap
}

export function resolveBlockSize(
  node: { size?: SizeClass; responsive?: ResponsiveRules },
  ctx: LayoutContext,
): SizeClass | undefined {
  let size = node.size

  for (const key of activeBreakpoints(breakpointFor(ctx.width))) {
    const override = node.responsive?.[key]?.size
    if (override) size = override
  }

  return size
}

function collectHide(node: LayoutNode, ctx: LayoutContext, hidden: Set<string>): void {
  const rules = 'responsive' in node ? node.responsive : undefined
  for (const key of activeBreakpoints(breakpointFor(ctx.width))) {
    rules?.[key]?.hide?.forEach((ref) => hidden.add(ref))
  }
  if (isLandscape(ctx)) {
    rules?.landscape?.hide?.forEach((ref) => hidden.add(ref))
  }
  if (isLow(ctx)) {
    rules?.lowTier?.hide?.forEach((ref) => hidden.add(ref))
  }

  if (node.type === 'stack' || node.type === 'grid' || node.type === 'region') {
    node.children.forEach((child) => collectHide(child, ctx, hidden))
  }
}

/** 低配时被隐藏的块；渲染层直接跳过，不需要重排。 */
export function collectHiddenRefs(layout: LayoutNode, ctx: LayoutContext): Set<string> {
  const hidden = new Set<string>()
  collectHide(layout, ctx, hidden)
  return hidden
}

/** 低配时是否停止轮播/动画。 */
export function isLowTierStatic(layout: LayoutNode, ctx: LayoutContext): boolean {
  if (!isLow(ctx)) return false
  let stat = false
  const visit = (node: LayoutNode) => {
    if ('responsive' in node && node.responsive?.lowTier?.static) stat = true
    if (node.type === 'stack' || node.type === 'grid' || node.type === 'region') {
      node.children.forEach(visit)
    }
  }
  visit(layout)
  return stat
}
