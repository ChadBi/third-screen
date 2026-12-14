import type { BlockInstance, LayoutNode, LayoutRole, SizeClass } from '../spec/types'
import { manifestById } from '../widgets/manifests'
import {
  MAX_COST2_BLOCKS,
  MAX_COST3_BLOCKS,
  MAX_LAYOUT_BLOCKS,
  MAX_LAYOUT_DEPTH,
  MAX_LAYOUT_NODES,
} from './schema'

export interface LayoutIssue {
  path: Array<string | number>
  message: string
}

interface BlockNodeUse {
  ref: string
  role: LayoutRole | null
  size?: SizeClass
  path: Array<string | number>
}

interface WalkState {
  nodes: number
  depthReported: boolean
  mainRegions: number
  blockUses: BlockNodeUse[]
  issues: LayoutIssue[]
}

const ROLE_MAIN: LayoutRole = 'main'

function walk(
  node: LayoutNode,
  role: LayoutRole | null,
  depth: number,
  state: WalkState,
  path: Array<string | number>,
): void {
  state.nodes += 1
  if (state.nodes > MAX_LAYOUT_NODES) {
    if (state.nodes === MAX_LAYOUT_NODES + 1) {
      state.issues.push({ path, message: `布局节点超过 ${MAX_LAYOUT_NODES} 个` })
    }
    return
  }

  if (depth > MAX_LAYOUT_DEPTH) {
    if (!state.depthReported) {
      state.depthReported = true
      state.issues.push({ path, message: `布局嵌套超过 ${MAX_LAYOUT_DEPTH} 层` })
    }
    return
  }

  switch (node.type) {
    case 'region': {
      if (role !== null) {
        state.issues.push({ path, message: 'region 不允许嵌套，角色语义只能出现在根层' })
      }
      if (node.role === ROLE_MAIN) state.mainRegions += 1
      node.children.forEach((child, index) => {
        walk(child, node.role, depth + 1, state, [...path, 'children', index])
      })
      return
    }
    case 'stack':
    case 'grid': {
      node.children.forEach((child, index) => {
        walk(child, role, depth + 1, state, [...path, 'children', index])
      })
      return
    }
    case 'block': {
      state.blockUses.push({ ref: node.ref, role, size: node.size, path })
      return
    }
    case 'spacer':
      return
  }
}

/**
 * 布局约束校验（L4）：结构 schema 之外的“能不能这么排”。
 * 返回结构化 issue，供 AI 修复轮与编辑器提示共用，不抛错。
 */
export function validateLayout(layout: LayoutNode, blocks: BlockInstance[]): LayoutIssue[] {
  const state: WalkState = {
    nodes: 0,
    depthReported: false,
    mainRegions: 0,
    blockUses: [],
    issues: [],
  }

  walk(layout, null, 1, state, ['layout'])

  if (state.mainRegions !== 1) {
    state.issues.push({
      path: ['layout'],
      message: `main region 必须恰好 1 个，当前 ${state.mainRegions} 个`,
    })
  }

  if (blocks.length > MAX_LAYOUT_BLOCKS) {
    state.issues.push({ path: ['blocks'], message: `单屏最多 ${MAX_LAYOUT_BLOCKS} 个块` })
  }

  const blockMap = new Map(blocks.map((block) => [block.id, block]))
  const seen = new Set<string>()

  state.blockUses.forEach((use) => {
    const block = blockMap.get(use.ref)
    if (!block) {
      state.issues.push({ path: use.path, message: `布局引用了不存在的块 ${use.ref}` })
      return
    }
    if (seen.has(use.ref)) {
      state.issues.push({ path: use.path, message: `块 ${use.ref} 在布局中出现多次` })
    }
    seen.add(use.ref)

    const manifest = manifestById(block.widget)
    if (!manifest) return

    if (use.role && !manifest.roles.includes(use.role)) {
      state.issues.push({
        path: use.path,
        message: `组件 ${block.widget} 不支持 ${use.role} 角色`,
      })
    }
    if (use.size && !manifest.sizes.includes(use.size)) {
      state.issues.push({
        path: use.path,
        message: `组件 ${block.widget} 不支持 ${use.size} 尺寸`,
      })
    }
  })

  for (const block of blocks) {
    if (!seen.has(block.id)) {
      state.issues.push({ path: ['blocks', block.id], message: `块 ${block.id} 没有被布局引用` })
    }
  }

  // 成本预算：保护旧机。成本按 manifest 计算，不按组件名硬编码。
  let cost3 = 0
  let cost2 = 0
  for (const block of blocks) {
    const manifest = manifestById(block.widget)
    if (!manifest) continue
    if (manifest.perf.cost === 3) cost3 += 1
    if (manifest.perf.cost === 2) cost2 += 1
  }
  if (cost3 > MAX_COST3_BLOCKS) {
    state.issues.push({ path: ['blocks'], message: `单屏最多 ${MAX_COST3_BLOCKS} 个重成本组件` })
  }
  if (cost2 > MAX_COST2_BLOCKS) {
    state.issues.push({ path: ['blocks'], message: `单屏最多 ${MAX_COST2_BLOCKS} 个中成本组件` })
  }

  return state.issues
}
