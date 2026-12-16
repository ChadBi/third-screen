import { create } from 'zustand'
import type { BlockInstance, ScreenDoc, SizeClass, WidgetProps } from '../core/spec/types'
import type { ScreenSpec } from '../core/model'
import type { ValidationIssue } from '../core/spec/validate'
import { collectBlockRoles, validateDoc } from '../core/spec/validate'
import { migrateScreenSpec } from '../core/spec/migrate'
import { appendBlockToMain, removeBlockFromLayout, updateBlockNodeSize } from '../core/layout/edit'
import { clampText, mergeDefaults } from '../core/widgets/manifest'
import { manifestById } from '../core/widgets/manifests'
import { loadDocRecord, subscribeDocRecords } from '../data/client/docs'
import { commitDoc } from '../data/client/sync'

const KEY_PREFIX = 'third-screen:doc:v1:'

interface DocStore {
  spaceId: string | null
  doc: ScreenDoc | null
  fallbackSpec: ScreenSpec | null
  error: string | null
  init: (spaceId: string, fallbackSpec?: ScreenSpec | null) => void
  ensureDoc: () => boolean
  addWidget: (widget: string) => boolean
  removeBlock: (blockId: string) => boolean
  updateProps: (blockId: string, patch: WidgetProps) => boolean
  updateSize: (blockId: string, size: SizeClass) => boolean
  /** 编辑器点“应用”：整份草稿先过 validateDoc，再持久化并同步屏端。 */
  applyDoc: (doc: ScreenDoc) => boolean
  reset: () => void
  clearError: () => void
}

/** 屏文档的本机键；走查 P0 的本机空间探测也要读它，所以对外暴露。 */
export function localDocKey(spaceId: string): string {
  return `${KEY_PREFIX}${spaceId}`
}

const storageKey = localDocKey

function persist(spaceId: string, doc: ScreenDoc): void {
  try {
    localStorage.setItem(storageKey(spaceId), JSON.stringify(doc))
  } catch {
    // 存不下时保留内存文档，屏端仍可渲染
  }
}

function load(spaceId: string): ScreenDoc | null {
  try {
    const raw = localStorage.getItem(storageKey(spaceId))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    const result = validateDoc(parsed, { origin: 'manual' })
    return result.ok ? result.doc : null
  } catch {
    return null
  }
}

function nextBlockId(doc: ScreenDoc, widget: string): string {
  const used = new Set(doc.blocks.map((block) => block.id))
  let index = doc.blocks.length + 1
  let id = `b${index}_${widget}`
  while (used.has(id)) {
    index += 1
    id = `b${index}_${widget}`
  }
  return id
}

function fallbackDoc(spec: ScreenSpec | null, now: number): ScreenDoc {
  if (spec) return migrateScreenSpec(spec, { id: 'scr_manual', now })
  return {
    version: '2.0',
    id: 'scr_manual',
    title: '我的屏',
    theme: { id: 'dorm-night' },
    density: 'comfortable',
    fontScale: 1,
    layout: {
      type: 'region',
      role: 'main',
      children: [
        {
          type: 'stack',
          direction: 'column',
          gap: 'md',
          padding: 'lg',
          children: [{ type: 'block', ref: 'b1_clock', size: 'md' }],
        },
      ],
    },
    blocks: [
      {
        id: 'b1_clock',
        widget: 'clock',
        widgetVersion: 2,
        props: { format: 'auto' } as WidgetProps,
        visibility: 'space',
        size: 'md',
      },
    ],
    meta: { source: 'manual', createdAt: now, updatedAt: now },
  }
}

function firstIssue(issues: ValidationIssue[]): string {
  const issue = issues[0]
  return issue ? `${issue.layer}：${issue.path.join('.')} ${issue.message}` : '配置不合法'
}

function commit(
  get: () => DocStore,
  set: (partial: Partial<DocStore>) => void,
  doc: ScreenDoc,
  broadcast = false,
): boolean {
  const validated = validateDoc(doc, { origin: 'manual' })
  if (!validated.ok) {
    set({ error: firstIssue(validated.issues) })
    return false
  }
  const spaceId = get().spaceId
  if (spaceId) persist(spaceId, validated.doc)
  set({ doc: validated.doc, error: null })
  // 只有「应用」才推送；草稿与撤销的中间态不上屏（D066）。
  if (broadcast) void commitDoc(validated.doc)
  return true
}

/** 订阅 doc 域的远端投影：另一端的「应用」与断线补发的快照都在这里落地。 */
let stopDocRecords: (() => void) | null = null

function watchDocRecords(
  spaceId: string,
  get: () => DocStore,
  set: (partial: Partial<DocStore>) => void,
): void {
  stopDocRecords?.()

  const pull = async () => {
    const record = await loadDocRecord(spaceId)
    if (!record || record.id !== spaceId) return

    const validated = validateDoc(record.doc, { origin: 'manual' })
    if (!validated.ok) return

    const current = get().doc
    if (current && JSON.stringify(current) === JSON.stringify(validated.doc)) return

    persist(spaceId, validated.doc)
    set({ doc: validated.doc, error: null })
  }

  stopDocRecords = subscribeDocRecords(() => {
    void pull()
  })
  void pull()
}

export const useDocStore = create<DocStore>((set, get) => ({
  spaceId: null,
  doc: null,
  fallbackSpec: null,
  error: null,

  init: (spaceId, fallbackSpec) => {
    if (get().spaceId === spaceId) {
      set({ fallbackSpec: fallbackSpec ?? get().fallbackSpec })
      return
    }
    set({
      spaceId,
      doc: load(spaceId),
      fallbackSpec: fallbackSpec ?? null,
      error: null,
    })
    watchDocRecords(spaceId, get, set)
  },

  ensureDoc: () => {
    if (get().doc) return true
    const now = Date.now()
    const doc = fallbackDoc(get().fallbackSpec, now)
    return commit(get, set, doc)
  },

  addWidget: (widget) => {
    const manifest = manifestById(widget)
    if (!manifest) {
      set({ error: `未注册的组件 ${widget}` })
      return false
    }
    if (!get().doc && !get().ensureDoc()) return false

    const doc = get().doc
    if (!doc) return false

    const id = nextBlockId(doc, widget)
    const parsed = manifest.props.safeParse(manifest.defaults)
    if (!parsed.success) {
      set({ error: `${manifest.title} 默认配置不合法` })
      return false
    }
    const size = manifest.sizes.includes('md') ? 'md' : manifest.sizes[0]
    const block: BlockInstance = {
      id,
      widget,
      widgetVersion: manifest.version,
      props: parsed.data as WidgetProps,
      visibility: 'space',
      ...(size ? { size } : {}),
    }
    const layout = appendBlockToMain(doc.layout, id, size)

    return commit(get, set, {
      ...doc,
      layout,
      blocks: [...doc.blocks, block],
      meta: { ...doc.meta, updatedAt: Date.now() },
    })
  },

  removeBlock: (blockId) => {
    const doc = get().doc
    if (!doc) return false
    if (doc.blocks.length <= 1) {
      set({ error: '至少保留一个组件' })
      return false
    }
    const blocks = doc.blocks.filter((block) => block.id !== blockId)
    const layout = removeBlockFromLayout(doc.layout, blockId)
    return commit(get, set, {
      ...doc,
      blocks,
      layout,
      meta: { ...doc.meta, updatedAt: Date.now() },
    })
  },

  updateProps: (blockId, patch) => {
    const doc = get().doc
    if (!doc) return false
    const block = doc.blocks.find((item) => item.id === blockId)
    if (!block) return false
    const manifest = manifestById(block.widget)
    if (!manifest) return false

    const merged = mergeDefaults(manifest.defaults, { ...block.props, ...patch })
    const parsed = manifest.props.safeParse(merged)
    if (!parsed.success) {
      set({ error: parsed.error.issues[0]?.message ?? '配置不合法' })
      return false
    }

    const role = collectBlockRoles(doc.layout).get(blockId) ?? 'main'
    const props = clampText(manifest, role, parsed.data as WidgetProps)
    return commit(get, set, {
      ...doc,
      blocks: doc.blocks.map((item) => (item.id === blockId ? { ...item, props } : item)),
      meta: { ...doc.meta, updatedAt: Date.now() },
    })
  },

  updateSize: (blockId, size) => {
    const doc = get().doc
    if (!doc) return false
    const block = doc.blocks.find((item) => item.id === blockId)
    if (!block) return false
    const manifest = manifestById(block.widget)
    if (!manifest || !manifest.sizes.includes(size)) return false

    return commit(get, set, {
      ...doc,
      layout: updateBlockNodeSize(doc.layout, blockId, size),
      blocks: doc.blocks.map((item) => (item.id === blockId ? { ...item, size } : item)),
      meta: { ...doc.meta, updatedAt: Date.now() },
    })
  },

  applyDoc: (doc) => {
    if (!get().spaceId) return false
    return commit(get, set, doc, true)
  },

  reset: () => {
    const spaceId = get().spaceId
    if (spaceId) {
      try {
        localStorage.removeItem(storageKey(spaceId))
      } catch {
        // 忽略
      }
    }
    set({ doc: null, error: null })
  },

  clearError: () => set({ error: null }),
}))
