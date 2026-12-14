import { create } from 'zustand'
import type { ScreenDoc } from '../core/spec/types'
import { validateDoc } from '../core/spec/validate'
import { applyPatch, createPatch } from '../core/editor/patch'
import type { DocPatch } from '../core/editor/patch'

const HISTORY_LIMIT = 20
const MERGE_WINDOW_MS = 800

function clone(doc: ScreenDoc): ScreenDoc {
  return JSON.parse(JSON.stringify(doc)) as ScreenDoc
}

function same(left: ScreenDoc | null, right: ScreenDoc | null): boolean {
  if (!left || !right) return left === right
  return JSON.stringify(left) === JSON.stringify(right)
}

interface HistoryEntry {
  patch: DocPatch
  at: number
  mergeKey?: string
}

interface EditorStore {
  base: ScreenDoc | null
  draft: ScreenDoc | null
  selectedId: string | null
  undoStack: HistoryEntry[]
  redoStack: HistoryEntry[]
  error: string | null
  notice: string | null
  begin: (doc: ScreenDoc) => void
  discard: () => void
  select: (blockId: string | null) => void
  apply: (label: string, next: ScreenDoc, mergeKey?: string) => boolean
  undo: () => boolean
  redo: () => boolean
  reset: () => void
  clearNotice: () => void
  clearError: () => void
}

function firstIssue(issues: ReturnType<typeof validateDoc>): string {
  if (issues.ok) return ''
  const issue = issues.issues[0]
  return issue ? `${issue.path.join('.')}：${issue.message}` : '配置不合法'
}

export const useEditorStore = create<EditorStore>((set, get) => ({
  base: null,
  draft: null,
  selectedId: null,
  undoStack: [],
  redoStack: [],
  error: null,
  notice: null,

  begin: (doc) => {
    const { base, draft } = get()
    if (base && draft && base.id === doc.id) {
      if (same(doc, draft)) {
        // 自己刚应用的结果：更新基准，不提示“被他人修改”。
        set({ base: clone(doc), notice: null })
      } else if (same(draft, base) && !same(doc, base)) {
        // 没有本地修改时直接接收远端新版本，不打断用户。
        set({ base: clone(doc), draft: clone(doc) })
      } else if (!same(doc, base)) {
        set({ notice: '屏幕已被其他人修改' })
      }
      return
    }

    set({
      base: clone(doc),
      draft: clone(doc),
      selectedId: doc.blocks[0]?.id ?? null,
      undoStack: [],
      redoStack: [],
      error: null,
      notice: null,
    })
  },

  discard: () => {
    const base = get().base
    set({
      draft: base ? clone(base) : null,
      undoStack: [],
      redoStack: [],
      error: null,
      notice: '已放弃未应用的修改',
    })
  },

  select: (blockId) => set({ selectedId: blockId }),

  apply: (label, next, mergeKey) => {
    const draft = get().draft
    if (!draft) return false

    const validated = validateDoc(next, { origin: 'manual' })
    if (!validated.ok) {
      set({ error: firstIssue(validated) })
      return false
    }

    const patch = createPatch(label, draft, validated.doc)
    if (!patch) return false

    const undoStack = [...get().undoStack]
    const last = undoStack[undoStack.length - 1]
    const now = Date.now()

    if (mergeKey && last && last.mergeKey === mergeKey && now - last.at <= MERGE_WINDOW_MS) {
      const before = applyPatch(draft, last.patch, -1, { skipConflicts: false }).doc
      const merged = createPatch(label, before, validated.doc)
      if (merged) undoStack[undoStack.length - 1] = { patch: merged, at: now, mergeKey }
    } else {
      undoStack.push({ patch, at: now, mergeKey })
    }

    set({
      draft: clone(validated.doc),
      undoStack: undoStack.slice(-HISTORY_LIMIT),
      redoStack: [],
      error: null,
      notice: null,
    })
    return true
  },

  undo: () => {
    const { draft, undoStack, redoStack } = get()
    const entry = undoStack[undoStack.length - 1]
    if (!draft || !entry) return false

    const result = applyPatch(draft, entry.patch, -1)
    const validated = validateDoc(result.doc, { origin: 'manual' })
    if (!validated.ok) {
      set({ error: firstIssue(validated) })
      return false
    }

    set({
      draft: validated.doc,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, entry].slice(-HISTORY_LIMIT),
      error: null,
      notice: result.skipped.length > 0 ? '部分内容已被他人修改，已跳过' : null,
    })
    return true
  },

  redo: () => {
    const { draft, undoStack, redoStack } = get()
    const entry = redoStack[redoStack.length - 1]
    if (!draft || !entry) return false

    const result = applyPatch(draft, entry.patch, 1)
    const validated = validateDoc(result.doc, { origin: 'manual' })
    if (!validated.ok) {
      set({ error: firstIssue(validated) })
      return false
    }

    set({
      draft: validated.doc,
      undoStack: [...undoStack, entry].slice(-HISTORY_LIMIT),
      redoStack: redoStack.slice(0, -1),
      error: null,
      notice: result.skipped.length > 0 ? '部分内容已被他人修改，已跳过' : null,
    })
    return true
  },

  reset: () =>
    set({
      base: null,
      draft: null,
      selectedId: null,
      undoStack: [],
      redoStack: [],
      error: null,
      notice: null,
    }),

  clearNotice: () => set({ notice: null }),
  clearError: () => set({ error: null }),
}))
