import type { BlockInstance, LayoutNode, ScreenDoc, SizeClass, WidgetProps } from '../spec/types'
import {
  findBlockPlacement,
  insertBlockAfter,
  orderedBlockRefs,
  removeBlockFromLayout,
  updateBlockNodeSize,
} from '../layout/edit'
import type { BlockPlacement } from '../layout/edit'

/**
 * 编辑器撤销补丁（M2 7.9）：只记录结构节点与变化字段，不存整份文档。
 * 撤销时若目标字段已被其他人改过，跳过该字段而不是覆盖别人的修改。
 */
export type DocFieldName = 'title' | 'density' | 'fontScale' | 'themeId' | 'themeAccent'
export type DocFieldValue = string | number | undefined

export interface DocFieldChange {
  type: 'doc'
  field: DocFieldName
  before: DocFieldValue
  after: DocFieldValue
}

export interface BlockField {
  widget?: string
  widgetVersion?: number
  props?: WidgetProps
  visibility?: BlockInstance['visibility']
  size?: SizeClass
}

export interface BlockAdd {
  type: 'block.add'
  block: BlockInstance
  nodeSize?: SizeClass
  /** 插在哪个块之后；空表示 main 末尾。 */
  afterRef: string | null
}

export interface BlockRemove {
  type: 'block.remove'
  block: BlockInstance
  blockIndex: number
  placement: BlockPlacement
}

export interface BlockUpdate {
  type: 'block.update'
  id: string
  before: BlockField
  after: BlockField
}

export interface BlockMove {
  type: 'block.move'
  id: string
  from: BlockPlacement
  to: BlockPlacement
}

export interface NodeSize {
  type: 'node.size'
  id: string
  before: SizeClass | undefined
  after: SizeClass | undefined
}

export type PatchOp = DocFieldChange | BlockAdd | BlockRemove | BlockUpdate | BlockMove | NodeSize

export interface DocPatch {
  label: string
  ops: PatchOp[]
}

export interface ApplyResult {
  doc: ScreenDoc
  /** 被远程修改过而跳过的字段/块，用于提示“部分内容已被他人修改”。 */
  skipped: string[]
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function docFieldValue(doc: ScreenDoc, field: DocFieldName): DocFieldValue {
  switch (field) {
    case 'title':
      return doc.title
    case 'density':
      return doc.density
    case 'fontScale':
      return doc.fontScale
    case 'themeId':
      return doc.theme.id
    case 'themeAccent':
      return doc.theme.accent
  }
}

function setDocField(doc: ScreenDoc, field: DocFieldName, value: DocFieldValue): void {
  switch (field) {
    case 'title':
      if (typeof value === 'string') doc.title = value
      return
    case 'density':
      if (value === 'compact' || value === 'comfortable' || value === 'spacious') doc.density = value
      return
    case 'fontScale':
      if (typeof value === 'number') doc.fontScale = value
      return
    case 'themeId':
      if (typeof value === 'string') doc.theme.id = value
      return
    case 'themeAccent':
      if (typeof value === 'string') doc.theme.accent = value
      else delete doc.theme.accent
      return
  }
}

function blockFields(block: BlockInstance): BlockField {
  return {
    widget: block.widget,
    widgetVersion: block.widgetVersion,
    props: block.props,
    visibility: block.visibility,
    ...(block.size ? { size: block.size } : {}),
  }
}

function diffBlock(before: BlockInstance, after: BlockInstance): BlockUpdate | null {
  const left = blockFields(before)
  const right = blockFields(after)
  const beforePatch: BlockField = {}
  const afterPatch: BlockField = {}

  for (const key of Object.keys(left) as Array<keyof BlockField>) {
    if (!same(left[key], right[key])) {
      Object.assign(beforePatch, { [key]: left[key] })
      Object.assign(afterPatch, { [key]: right[key] })
    }
  }
  if (Object.keys(afterPatch).length === 0) return null
  return { type: 'block.update', id: after.id, before: beforePatch, after: afterPatch }
}

function nodeSizeOf(layout: LayoutNode, ref: string): SizeClass | undefined {
  let size: SizeClass | undefined
  const visit = (node: LayoutNode) => {
    if (node.type === 'block') {
      if (node.ref === ref) size = node.size
      return
    }
    if (node.type === 'stack' || node.type === 'grid' || node.type === 'region') {
      node.children.forEach(visit)
    }
  }
  visit(layout)
  return size
}

function placementKey(placement: BlockPlacement): string {
  return `${placement.parentPath.join('.')}#${placement.index}#${placement.role ?? ''}`
}

export function createPatch(label: string, before: ScreenDoc, after: ScreenDoc): DocPatch | null {
  const ops: PatchOp[] = []

  const fields: DocFieldName[] = ['title', 'density', 'fontScale', 'themeId', 'themeAccent']
  for (const field of fields) {
    const left = docFieldValue(before, field)
    const right = docFieldValue(after, field)
    if (!same(left, right)) ops.push({ type: 'doc', field, before: left, after: right })
  }

  const beforeBlocks = new Map(before.blocks.map((block) => [block.id, block]))
  const afterBlocks = new Map(after.blocks.map((block) => [block.id, block]))
  const afterOrder = orderedBlockRefs(after.layout)

  for (const block of before.blocks) {
    if (afterBlocks.has(block.id)) continue
    const placement = findBlockPlacement(before.layout, block.id)
    if (placement) {
      ops.push({
        type: 'block.remove',
        block,
        blockIndex: before.blocks.findIndex((item) => item.id === block.id),
        placement,
      })
    }
  }

  const beforeOrder = orderedBlockRefs(before.layout)
  for (const block of after.blocks) {
    if (beforeBlocks.has(block.id)) continue
    const order = afterOrder.indexOf(block.id)
    ops.push({
      type: 'block.add',
      block,
      nodeSize: nodeSizeOf(after.layout, block.id),
      afterRef: order > 0 ? (afterOrder[order - 1] ?? null) : null,
    })
  }

  for (const block of after.blocks) {
    const previous = beforeBlocks.get(block.id)
    if (!previous) continue
    const update = diffBlock(previous, block)
    if (update) ops.push(update)

    const sizeBefore = nodeSizeOf(before.layout, block.id)
    const sizeAfter = nodeSizeOf(after.layout, block.id)
    if (!same(sizeBefore, sizeAfter)) {
      ops.push({ type: 'node.size', id: block.id, before: sizeBefore, after: sizeAfter })
    }

    const from = findBlockPlacement(before.layout, block.id)
    const to = findBlockPlacement(after.layout, block.id)
    if (!from || !to) continue
    const indexBefore = beforeOrder.indexOf(block.id)
    const indexAfter = afterOrder.indexOf(block.id)
    if (placementKey(from) !== placementKey(to) || indexBefore !== indexAfter) {
      ops.push({ type: 'block.move', id: block.id, from, to })
    }
  }

  return ops.length > 0 ? { label, ops } : null
}

function applyMove(layout: LayoutNode, ref: string, target: BlockPlacement): LayoutNode {
  const current = findBlockPlacement(layout, ref)
  if (!current) return layout

  // 先移除，再按目标路径定位；目标路径由 createPatch 在“移除前”的树上计算，
  // 所以只对同一父容器做索引修正，跨容器用目标分区末尾兜底。
  let next = removeBlockFromLayout(layout, ref)
  const container = containerAt(next, target.parentPath)
  if (!container) return layout

  const index = Math.max(0, Math.min(container.children.length, target.index))
  container.children.splice(index, 0, { type: 'block', ref })
  return next
}

type ContainerNode = Extract<LayoutNode, { children: LayoutNode[] }>

function containerAt(layout: LayoutNode, path: number[]): ContainerNode | null {
  let node: LayoutNode = layout
  for (const index of path) {
    if (node.type !== 'stack' && node.type !== 'grid' && node.type !== 'region') return null
    const child = node.children[index]
    if (!child) return null
    node = child
  }
  return node.type === 'stack' || node.type === 'grid' || node.type === 'region' ? node : null
}

function applyBlockUpdate(block: BlockInstance, fields: BlockField): BlockInstance {
  const next: BlockInstance = { ...block, ...fields }
  if ('size' in fields && !fields.size) delete next.size
  return next
}

export interface ApplyPatchOptions {
  /** 撤销 / 重做时检查字段当前值是否仍等于本地记录，默认开启。 */
  skipConflicts?: boolean
}

/** direction=1 重做（应用 after），direction=-1 撤销（应用 before）。 */
export function applyPatch(
  doc: ScreenDoc,
  patch: DocPatch,
  direction: 1 | -1,
  options: ApplyPatchOptions = {},
): ApplyResult {
  const skipConflicts = options.skipConflicts ?? true
  const next = JSON.parse(JSON.stringify(doc)) as ScreenDoc
  const skipped: string[] = []
  const ops = direction === 1 ? patch.ops : [...patch.ops].reverse()

  for (const op of ops) {
    if (op.type === 'doc') {
      const current = docFieldValue(next, op.field)
      const from = direction === 1 ? op.before : op.after
      const to = direction === 1 ? op.after : op.before
      if (skipConflicts && !same(current, from)) {
        skipped.push(op.field)
        continue
      }
      setDocField(next, op.field, to)
      continue
    }

    if (op.type === 'block.add') {
      const exists = next.blocks.some((block) => block.id === op.block.id)
      if (direction === 1) {
        if (exists) continue
        next.blocks.push(op.block)
        next.layout = insertBlockAfter(next.layout, op.afterRef, {
          type: 'block',
          ref: op.block.id,
          ...(op.nodeSize ? { size: op.nodeSize } : {}),
        })
      } else {
        if (!exists) {
          skipped.push(op.block.id)
          continue
        }
        next.blocks = next.blocks.filter((block) => block.id !== op.block.id)
        next.layout = removeBlockFromLayout(next.layout, op.block.id)
      }
      continue
    }

    if (op.type === 'block.remove') {
      const index = next.blocks.findIndex((block) => block.id === op.block.id)
      if (direction === 1) {
        if (index < 0) {
          skipped.push(op.block.id)
          continue
        }
        next.blocks.splice(index, 1)
        next.layout = removeBlockFromLayout(next.layout, op.block.id)
      } else {
        if (index >= 0) continue
        const insertAt = Math.max(0, Math.min(next.blocks.length, op.blockIndex))
        next.blocks.splice(insertAt, 0, op.block)
        const root = containerAt(next.layout, op.placement.parentPath)
        if (root) {
          const at = Math.max(0, Math.min(root.children.length, op.placement.index))
          root.children.splice(at, 0, { type: 'block', ref: op.block.id, ...(op.block.size ? { size: op.block.size } : {}) })
        }
      }
      continue
    }

    if (op.type === 'block.update') {
      const index = next.blocks.findIndex((block) => block.id === op.id)
      if (index < 0) {
        skipped.push(op.id)
        continue
      }
      const block = next.blocks[index]
      if (!block) continue
      const from = direction === 1 ? op.before : op.after
      const to = direction === 1 ? op.after : op.before
      const conflicts = Object.keys(from).filter((key) => {
        const field = key as keyof BlockField
        return skipConflicts && !same(block[field], from[field])
      })
      if (conflicts.length > 0 && conflicts.length === Object.keys(from).length) {
        skipped.push(op.id)
        continue
      }
      const patchFields: BlockField = {}
      for (const key of Object.keys(to) as Array<keyof BlockField>) {
        if (conflicts.includes(key)) continue
        Object.assign(patchFields, { [key]: to[key] })
      }
      next.blocks[index] = applyBlockUpdate(block, patchFields)
      continue
    }

    if (op.type === 'node.size') {
      const block = next.blocks.find((item) => item.id === op.id)
      if (!block) {
        skipped.push(op.id)
        continue
      }
      const from = direction === 1 ? op.before : op.after
      const to = direction === 1 ? op.after : op.before
      const current = nodeSizeOf(next.layout, op.id)
      if (skipConflicts && !same(current, from)) {
        skipped.push(op.id)
        continue
      }
      next.layout = updateBlockNodeSize(next.layout, op.id, to)
      continue
    }

    if (op.type === 'block.move') {
      const exists = next.blocks.some((block) => block.id === op.id)
      if (!exists) {
        skipped.push(op.id)
        continue
      }
      const current = findBlockPlacement(next.layout, op.id)
      const from = direction === 1 ? op.from : op.to
      if (skipConflicts && (!current || placementKey(current) !== placementKey(from))) {
        skipped.push(op.id)
        continue
      }
      const to = direction === 1 ? op.to : op.from
      next.layout = applyMove(next.layout, op.id, to)
    }
  }

  return { doc: next, skipped }
}
