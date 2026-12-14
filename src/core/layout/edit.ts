import type { BlockNode, LayoutNode, SizeClass } from '../spec/types'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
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
