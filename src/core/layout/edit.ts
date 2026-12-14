import type { BlockNode, LayoutNode, LayoutRole, SizeClass } from '../spec/types'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

type ContainerNode = Extract<LayoutNode, { children: LayoutNode[] }>

function isContainer(node: LayoutNode): node is ContainerNode {
  return node.type === 'stack' || node.type === 'grid' || node.type === 'region'
}

export interface BlockPlacement {
  /** 从根到父容器的子节点索引路径。 */
  parentPath: number[]
  index: number
  role: LayoutRole | null
}

/** 布局树是唯一顺序来源；编辑器上下移与移分区都基于这份定位。 */
export function findBlockPlacement(layout: LayoutNode, ref: string): BlockPlacement | null {
  const visit = (node: LayoutNode, role: LayoutRole | null, path: number[]): BlockPlacement | null => {
    if (node.type === 'block') return node.ref === ref ? { parentPath: path, index: -1, role } : null
    if (!isContainer(node)) return null

    const nextRole = node.type === 'region' ? node.role : role
    for (let index = 0; index < node.children.length; index += 1) {
      const child = node.children[index]
      if (child.type === 'block' && child.ref === ref) {
        return { parentPath: path, index, role: nextRole }
      }
      const found = visit(child, nextRole, [...path, index])
      if (found) return found
    }
    return null
  }

  return visit(layout, null, [])
}

function containerAt(layout: LayoutNode, path: number[]): ContainerNode | null {
  let node: LayoutNode = layout
  for (const index of path) {
    if (!isContainer(node)) return null
    const child = node.children[index]
    if (!child) return null
    node = child
  }
  return isContainer(node) ? node : null
}

export function orderedBlockRefs(layout: LayoutNode): string[] {
  const refs: string[] = []
  const visit = (node: LayoutNode) => {
    if (node.type === 'block') {
      refs.push(node.ref)
      return
    }
    if (isContainer(node)) node.children.forEach(visit)
  }
  visit(layout)
  return refs
}

export function blockRegion(layout: LayoutNode, ref: string): LayoutRole | null {
  return findBlockPlacement(layout, ref)?.role ?? null
}

/** 上移 / 下移只交换同一父容器内的相邻块，不跨容器、不循环。 */
export function moveBlockInLayout(
  layout: LayoutNode,
  ref: string,
  direction: -1 | 1,
): LayoutNode {
  const placement = findBlockPlacement(layout, ref)
  if (!placement) return layout

  const next = clone(layout)
  const container = containerAt(next, placement.parentPath)
  if (!container) return layout

  let target = placement.index + direction
  while (target >= 0 && target < container.children.length) {
    const node = container.children[target]
    if (node?.type === 'block') break
    target += direction
  }
  if (target < 0 || target >= container.children.length) return layout

  const [node] = container.children.splice(placement.index, 1)
  if (!node) return layout
  container.children.splice(target, 0, node)
  return next
}

/** 按钮可用性：与移动逻辑同一套 sibling 扫描，避免“按钮亮着但点不动”。 */
export function canMoveBlock(layout: LayoutNode, ref: string, direction: -1 | 1): boolean {
  const placement = findBlockPlacement(layout, ref)
  if (!placement) return false
  const container = containerAt(layout, placement.parentPath)
  if (!container) return false

  let target = placement.index + direction
  while (target >= 0 && target < container.children.length) {
    if (container.children[target]?.type === 'block') return true
    target += direction
  }
  return false
}

/** 移到分区：只重写目标容器的 children，不改 blocks 数组顺序。 */
export function moveBlockToRegion(
  layout: LayoutNode,
  ref: string,
  role: LayoutRole,
): LayoutNode {
  const placement = findBlockPlacement(layout, ref)
  if (!placement) return layout
  if (placement.role === role) return layout

  const next = clone(layout)
  const source = containerAt(next, placement.parentPath)
  if (!source) return layout
  const [node] = source.children.splice(placement.index, 1)
  if (!node) return layout

  const targetRegion = findRegion(next, role)
  if (!targetRegion) return layout

  const stack = targetRegion.children.find(
    (child): child is Extract<LayoutNode, { type: 'stack' }> =>
      child.type === 'stack' && child.direction === 'column',
  )
  if (stack) stack.children.push(node)
  else targetRegion.children.push(node)
  return next
}

function findRegion(node: LayoutNode, role: LayoutRole): Extract<LayoutNode, { type: 'region' }> | null {
  if (node.type === 'region') return node.role === role ? node : null
  if (!isContainer(node)) return null
  for (const child of node.children) {
    const found = findRegion(child, role)
    if (found) return found
  }
  return null
}

/** 插入到指定块之后；找不到参考块时退回 main 末尾。 */
export function insertBlockAfter(
  layout: LayoutNode,
  afterRef: string | null,
  node: BlockNode,
): LayoutNode {
  if (!afterRef) return appendBlockToMain(layout, node.ref, node.size)

  const next = clone(layout)
  const placement = findBlockPlacement(next, afterRef)
  if (!placement) return appendBlockToMain(next, node.ref, node.size)

  const container = containerAt(next, placement.parentPath)
  if (!container) return appendBlockToMain(next, node.ref, node.size)

  container.children.splice(placement.index + 1, 0, node)
  return next
}

function appendToMain(node: LayoutNode, block: BlockNode): boolean {
  if (node.type === 'region') {
    if (node.role !== 'main') return false

    const stack = node.children.find(
      (child): child is Extract<LayoutNode, { type: 'stack' }> =>
        child.type === 'stack' && child.direction === 'column',
    )
    if (stack) {
      stack.children.push(block)
      return true
    }
    node.children.push(block)
    return true
  }

  if (node.type === 'stack' || node.type === 'grid') {
    for (const child of node.children) {
      if (appendToMain(child, block)) return true
    }
  }

  return false
}

/** 最小编辑器只往 main 追加块；布局约束由 validateDoc 再兜底。 */
export function appendBlockToMain(layout: LayoutNode, ref: string, size?: SizeClass): LayoutNode {
  const next = clone(layout)
  const block: BlockNode = { type: 'block', ref, ...(size ? { size } : {}) }

  if (appendToMain(next, block)) return next

  return {
    type: 'region',
    role: 'main',
    children: [
      {
        type: 'stack',
        direction: 'column',
        gap: 'md',
        padding: 'lg',
        children: [block],
      },
    ],
  }
}

export function removeBlockFromLayout(layout: LayoutNode, ref: string): LayoutNode {
  const next = clone(layout)

  const visit = (node: LayoutNode): void => {
    if (node.type === 'stack' || node.type === 'grid' || node.type === 'region') {
      node.children = node.children.filter(
        (child) => !(child.type === 'block' && child.ref === ref),
      )
      node.children.forEach(visit)
    }
  }

  visit(next)
  return next
}

export function updateBlockNodeSize(
  layout: LayoutNode,
  ref: string,
  size: SizeClass | undefined,
): LayoutNode {
  const next = clone(layout)

  const visit = (node: LayoutNode): void => {
    if (node.type === 'block') {
      if (node.ref === ref) {
        if (size) node.size = size
        else delete node.size
      }
      return
    }
    if (node.type === 'stack' || node.type === 'grid' || node.type === 'region') {
      node.children.forEach(visit)
    }
  }

  visit(next)
  return next
}
