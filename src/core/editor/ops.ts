import type { BlockInstance, LayoutRole, ScreenDoc, SizeClass, WidgetProps } from '../spec/types'
import { collectBlockRoles, validateDoc } from '../spec/validate'
import { clampText, mergeDefaults } from '../widgets/manifest'
import type { WidgetManifest } from '../widgets/manifest'
import { manifestById } from '../widgets/manifests'
import {
  insertBlockAfter,
  moveBlockInLayout,
  moveBlockToRegion,
  removeBlockFromLayout,
  updateBlockNodeSize,
} from '../layout/edit'

export interface DocOpSuccess {
  ok: true
  doc: ScreenDoc
}

export interface DocOpFailure {
  ok: false
  error: string
}

export type DocOpResult = DocOpSuccess | DocOpFailure

function finalize(doc: ScreenDoc): DocOpResult {
  const result = validateDoc(doc, { origin: 'manual' })
  if (!result.ok) {
    const issue = result.issues[0]
    return { ok: false, error: issue ? `${issue.path.join('.')}：${issue.message}` : '配置不合法' }
  }
  return { ok: true, doc: result.doc }
}

function touch(doc: ScreenDoc): ScreenDoc {
  return { ...doc, meta: { ...doc.meta, updatedAt: Date.now() } }
}

export function nextBlockId(doc: ScreenDoc, widget: string): string {
  const used = new Set(doc.blocks.map((block) => block.id))
  let index = doc.blocks.length + 1
  let id = `b${index}_${widget}`
  while (used.has(id)) {
    index += 1
    id = `b${index}_${widget}`
  }
  return id
}

function defaultSize(manifest: WidgetManifest, role: LayoutRole): SizeClass | undefined {
  const preferred = manifest.sizes.includes('md') ? 'md' : manifest.sizes[0]
  if (role !== 'main' && preferred === 'hero') {
    return manifest.sizes.filter((size) => size !== 'hero').at(-1)
  }
  return preferred
}

export function addBlock(
  doc: ScreenDoc,
  widget: string,
  afterRef: string | null,
): DocOpResult & { blockId?: string } {
  const manifest = manifestById(widget)
  if (!manifest) return { ok: false, error: `未注册的组件 ${widget}` }

  const parsed = manifest.props.safeParse(manifest.defaults)
  if (!parsed.success) return { ok: false, error: `${manifest.title} 默认配置不合法` }

  const id = nextBlockId(doc, widget)
  const afterRole = afterRef ? (collectBlockRoles(doc.layout).get(afterRef) ?? 'main') : 'main'
  // 选中块所在分区不支持这个组件时，退回 main 末尾，不能插进不支持的分区。
  const targetAfter = afterRef && manifest.roles.includes(afterRole) ? afterRef : null
  const role = targetAfter ? afterRole : 'main'
  const size = defaultSize(manifest, role)
  const block: BlockInstance = {
    id,
    widget,
    widgetVersion: manifest.version,
    props: parsed.data as WidgetProps,
    visibility: 'space',
    ...(size ? { size } : {}),
  }

  const result = finalize({
    ...doc,
    layout: insertBlockAfter(doc.layout, targetAfter, {
      type: 'block',
      ref: id,
      ...(size ? { size } : {}),
    }),
    blocks: [...doc.blocks, block],
  })
  return result.ok ? { ...result, blockId: id } : result
}

/** 删除组件不删除数据：本机数据源按 id 继续保留，重新添加即可恢复。 */
export function deleteBlock(doc: ScreenDoc, blockId: string): DocOpResult {
  if (doc.blocks.length <= 1) return { ok: false, error: '屏幕至少需要一个组件' }
  return finalize(
    touch({
      ...doc,
      blocks: doc.blocks.filter((block) => block.id !== blockId),
      layout: removeBlockFromLayout(doc.layout, blockId),
    }),
  )
}

export function moveBlock(doc: ScreenDoc, blockId: string, direction: -1 | 1): DocOpResult {
  if (!doc.blocks.some((block) => block.id === blockId)) {
    return { ok: false, error: '组件不存在' }
  }
  return finalize(touch({ ...doc, layout: moveBlockInLayout(doc.layout, blockId, direction) }))
}

export function moveToRegion(doc: ScreenDoc, blockId: string, role: LayoutRole): DocOpResult {
  const block = doc.blocks.find((item) => item.id === blockId)
  if (!block) return { ok: false, error: '组件不存在' }
  const manifest = manifestById(block.widget)
  if (!manifest) return { ok: false, error: '组件未注册' }
  if (!manifest.roles.includes(role)) {
    return { ok: false, error: `${manifest.title} 不能放在 ${role}` }
  }
  if (block.size === 'hero' && role !== 'main') {
    return { ok: false, error: 'hero 尺寸只能放在主区域，请先改小' }
  }
  return finalize(touch({ ...doc, layout: moveBlockToRegion(doc.layout, blockId, role) }))
}

export function setBlockSize(doc: ScreenDoc, blockId: string, size: SizeClass): DocOpResult {
  const block = doc.blocks.find((item) => item.id === blockId)
  if (!block) return { ok: false, error: '组件不存在' }
  const manifest = manifestById(block.widget)
  if (!manifest) return { ok: false, error: '组件未注册' }
  if (!manifest.sizes.includes(size)) {
    return { ok: false, error: `${manifest.title} 不支持 ${size} 尺寸` }
  }
  const role = collectBlockRoles(doc.layout).get(blockId) ?? 'main'
  if (size === 'hero' && role !== 'main') {
    return { ok: false, error: 'hero 尺寸只能放在主区域' }
  }
  return finalize(
    touch({
      ...doc,
      layout: updateBlockNodeSize(doc.layout, blockId, size),
      blocks: doc.blocks.map((item) => (item.id === blockId ? { ...item, size } : item)),
    }),
  )
}

export function updateBlockProps(
  doc: ScreenDoc,
  blockId: string,
  patch: WidgetProps,
): DocOpResult {
  const block = doc.blocks.find((item) => item.id === blockId)
  if (!block) return { ok: false, error: '组件不存在' }
  const manifest = manifestById(block.widget)
  if (!manifest) return { ok: false, error: '组件未注册' }

  const merged = mergeDefaults(manifest.defaults, { ...block.props, ...patch })
  const parsed = manifest.props.safeParse(merged)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, error: issue ? `${issue.path.join('.')}：${issue.message}` : '配置不合法' }
  }
  const role = collectBlockRoles(doc.layout).get(blockId) ?? 'main'
  const props = clampText(manifest, role, parsed.data as WidgetProps)
  return finalize(
    touch({
      ...doc,
      blocks: doc.blocks.map((item) => (item.id === blockId ? { ...item, props } : item)),
    }),
  )
}

/** 编辑器只开放草案里允许的少量文档字段，避免变成自由 CSS 面板。 */
export function updateDocField(
  doc: ScreenDoc,
  field: 'title' | 'density' | 'fontScale' | 'themeId' | 'themeAccent',
  value: string | number | undefined,
): DocOpResult {
  const next: ScreenDoc = {
    ...doc,
    theme: { ...doc.theme },
  }
  if (field === 'title' && typeof value === 'string') next.title = value
  else if (field === 'density' && (value === 'compact' || value === 'comfortable' || value === 'spacious')) {
    next.density = value
  } else if (field === 'fontScale' && typeof value === 'number') next.fontScale = value
  else if (field === 'themeId' && typeof value === 'string') next.theme.id = value
  else if (field === 'themeAccent') {
    if (typeof value === 'string') next.theme.accent = value
    else delete next.theme.accent
  } else {
    return { ok: false, error: '字段值不合法' }
  }
  return finalize(touch(next))
}
