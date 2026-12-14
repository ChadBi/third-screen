import { useEffect, useMemo, useState } from 'react'
import { boardFeedItems } from '../core/board'
import { canMoveBlock, orderedBlockRefs } from '../core/layout/edit'
import type { LayoutRole, ScreenDoc, SizeClass, WidgetProps } from '../core/spec/types'
import { collectBlockRoles } from '../core/spec/validate'
import { THEMES } from '../core/theme/themes'
import { WIDGET_MANIFESTS, manifestById } from '../core/widgets/manifests'
import { DisplayShell } from '../renderer/DisplayShell'
import type { WidgetRuntime } from '../renderer/runtime'
import { useClockNow } from '../renderer/clock-source'
import {
  addBlock,
  deleteBlock,
  moveBlock,
  moveToRegion,
  setBlockSize,
  updateBlockProps,
  updateDocField,
} from '../core/editor/ops'
import { useDeviceStore } from '../stores/deviceStore'
import { useDocStore } from '../stores/docStore'
import { useEditorStore } from '../stores/editorStore'
import { useSpaceStore } from '../stores/spaceStore'
import { FIELDS, Field, WidgetDataEditor } from './WidgetInspector'

const ROLE_LABEL: Record<LayoutRole, string> = {
  header: '顶部',
  main: '主区域',
  aside: '侧栏',
  ticker: '滚动条',
  footer: '页脚',
}

const SIZE_LABEL: Record<SizeClass, string> = {
  sm: '小',
  md: '中',
  lg: '大',
  hero: '整屏',
}

const ROLE_OPTIONS: LayoutRole[] = ['header', 'main', 'aside', 'ticker', 'footer']
const SIZE_OPTIONS: SizeClass[] = ['sm', 'md', 'lg', 'hero']

function same(left: ScreenDoc | null, right: ScreenDoc | null): boolean {
  if (!left || !right) return left === right
  return JSON.stringify(left) === JSON.stringify(right)
}

export function EditorPanel() {
  const doc = useDocStore((state) => state.doc)
  const docError = useDocStore((state) => state.error)
  const ensureDoc = useDocStore((state) => state.ensureDoc)
  const applyDoc = useDocStore((state) => state.applyDoc)
  const clearDocError = useDocStore((state) => state.clearError)

  const base = useEditorStore((state) => state.base)
  const draft = useEditorStore((state) => state.draft)
  const selectedId = useEditorStore((state) => state.selectedId)
  const undoStack = useEditorStore((state) => state.undoStack)
  const redoStack = useEditorStore((state) => state.redoStack)
  const editorError = useEditorStore((state) => state.error)
  const notice = useEditorStore((state) => state.notice)
  const begin = useEditorStore((state) => state.begin)
  const select = useEditorStore((state) => state.select)
  const apply = useEditorStore((state) => state.apply)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)
  const discard = useEditorStore((state) => state.discard)
  const clearNotice = useEditorStore((state) => state.clearNotice)
  const clearEditorError = useEditorStore((state) => state.clearError)

  const lowPower = useDeviceStore((state) => state.lowPower)
  const space = useSpaceStore((state) => state.space)
  const events = useSpaceStore((state) => state.events)
  const now = useClockNow()

  const [libraryOpen, setLibraryOpen] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (doc) begin(doc)
  }, [doc, begin])

  const feed = useMemo(
    () =>
      space
        ? boardFeedItems(events, space.members, { order: 'latest', now, limit: 200 })
        : [],
    [events, now, space],
  )

  const runtime = useMemo<WidgetRuntime>(
    () => ({
      now,
      perfTier: lowPower ? 'low' : 'high',
      mode: 'control',
      canWrite: true,
      feed,
      silent: false,
      urgentCount: 0,
      screenId: draft?.id,
    }),
    [draft?.id, feed, lowPower, now],
  )

  const refs = draft ? orderedBlockRefs(draft.layout) : []
  const roles = draft ? collectBlockRoles(draft.layout) : new Map<string, LayoutRole>()
  const dirty = Boolean(draft && base && !same(draft, base))

  const costCount = (cost: 1 | 2 | 3) =>
    (draft?.blocks ?? []).filter((block) => manifestById(block.widget)?.perf.cost === cost).length
  const cost2 = costCount(2)
  const cost3 = costCount(3)

  const fail = (message: string) => {
    setLocalError(message)
    clearDocError()
    clearEditorError()
  }

  const run = (label: string, result: ReturnType<typeof addBlock>) => {
    if (!result.ok) {
      fail(result.error)
      return null
    }
    setLocalError(null)
    if (!apply(label, result.doc)) return null
    return result
  }

  if (!draft) {
    return (
      <section className="rounded-3xl bg-[var(--surface)] p-5 md:col-span-2">
        <p className="text-xs tracking-[0.18em] text-[var(--muted)]">屏幕编辑器</p>
        <p className="mt-2 text-sm leading-relaxed">
          当前是旧版屏。开始编辑会保留现有内容，并创建一份草稿；点“应用”前屏端不变。
        </p>
        <button
          type="button"
          onClick={() => {
            if (!ensureDoc()) fail('无法创建草稿，请检查本机存储')
          }}
          className="mt-3 min-h-11 rounded-full bg-[var(--accent)] px-5 text-sm font-medium text-[var(--bg)]"
        >
          开始编辑
        </button>
      </section>
    )
  }

  return (
    <section className="rounded-3xl bg-[var(--surface)] p-5 md:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">屏幕编辑器</p>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
            {dirty ? '有未应用的修改；屏端仍显示上一版' : '草稿已应用'}
            {' · '}
            撤销 {undoStack.length}/20
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={undo}
            disabled={undoStack.length === 0}
            aria-label="撤销"
            className="min-h-11 rounded-full border border-[var(--bg)] px-3 text-xs text-[var(--muted)] disabled:opacity-35"
          >
            撤销
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={redoStack.length === 0}
            aria-label="重做"
            className="min-h-11 rounded-full border border-[var(--bg)] px-3 text-xs text-[var(--muted)] disabled:opacity-35"
          >
            重做
          </button>
          <button
            type="button"
            onClick={() => {
              if (applyDoc(draft)) begin(draft)
            }}
            disabled={!dirty}
            className="min-h-11 rounded-full bg-[var(--accent)] px-5 text-sm font-medium text-[var(--bg)] disabled:opacity-40"
          >
            应用
          </button>
        </div>
      </div>

      {localError || docError || editorError || notice ? (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-xl bg-[var(--bg)] px-3 py-2">
          <p className="text-[11px] leading-relaxed text-[var(--danger)]" aria-live="polite">
            {localError ?? docError ?? editorError ?? notice}
          </p>
          <button
            type="button"
            onClick={() => {
              setLocalError(null)
              clearDocError()
              clearEditorError()
              clearNotice()
            }}
            className="shrink-0 text-[11px] text-[var(--muted)]"
          >
            关闭
          </button>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(180px,240px)_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-[240px] lg:mx-0">
          <div
            className="w-full overflow-hidden rounded-2xl border border-[var(--bg)]"
            style={{ aspectRatio: '9 / 16' }}
          >
            <DisplayShell
              doc={draft}
              perfTier={lowPower ? 'low' : 'high'}
              showPresent
              runtime={runtime}
              className="h-full"
            />
          </div>
          <p className="mt-2 text-center text-[10px] text-[var(--muted)]">
            9:16 预览 · 只渲染草稿
          </p>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--muted)]">
              组件 {refs.length} 个 · 中成本 {cost2}/3 · 重成本 {cost3}/1
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLibraryOpen((value) => !value)}
                className="min-h-11 rounded-full bg-[var(--bg)] px-3 text-xs"
              >
                {libraryOpen ? '收起组件库' : '添加组件'}
              </button>
              <button
                type="button"
                onClick={discard}
                disabled={!dirty}
                className="min-h-11 rounded-full px-3 text-xs text-[var(--muted)] disabled:opacity-35"
              >
                放弃修改
              </button>
            </div>
          </div>

          {libraryOpen ? (
            <div className="mt-2 rounded-2xl bg-[var(--bg)] p-3">
              <div className="flex flex-wrap gap-2">
                {WIDGET_MANIFESTS.filter((manifest) => manifest.status !== 'deprecated').map(
                  (manifest) => {
                    const blocked =
                      (manifest.perf.cost === 3 && cost3 >= 1) ||
                      (manifest.perf.cost === 2 && cost2 >= 3)
                    return (
                      <button
                        key={manifest.id}
                        type="button"
                        disabled={blocked}
                        title={blocked ? '成本预算已满' : manifest.ai.when}
                        onClick={() => {
                          const result = run(
                            `添加${manifest.title}`,
                            addBlock(draft, manifest.id, selectedId),
                          )
                          if (result?.blockId) {
                            select(result.blockId)
                            setLibraryOpen(false)
                          }
                        }}
                        className="min-h-11 rounded-full border border-[var(--surface)] px-3 text-xs disabled:opacity-35"
                      >
                        + {manifest.title}
                      </button>
                    )
                  },
                )}
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-[var(--muted)]">
                只列可用组件；成本超限的会置灰。新组件插入当前选中块之后，未选中时追加到主区域。
              </p>
            </div>
          ) : null}

          <ul className="mt-3 space-y-2">
            {refs.map((id, index) => {
              const block = draft.blocks.find((item) => item.id === id)
              if (!block) return null
              const manifest = manifestById(block.widget)
              if (!manifest) return null
              const role = roles.get(id) ?? 'main'
              const active = selectedId === id
              const selectedForDelete = refs.length <= 1

              return (
                <li key={id} className="rounded-2xl bg-[var(--bg)]">
                  <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => select(active ? null : id)}
                      aria-expanded={active}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="block truncate text-sm">
                        {index + 1}. {manifest.title}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-[var(--muted)]">
                        {ROLE_LABEL[role]} · {SIZE_LABEL[block.size ?? 'md']}
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-label={`上移${manifest.title}`}
                      disabled={!canMoveBlock(draft.layout, id, -1)}
                      onClick={() => run('上移组件', moveBlock(draft, id, -1))}
                      className="min-h-11 min-w-11 rounded-lg text-[var(--muted)] disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`下移${manifest.title}`}
                      disabled={!canMoveBlock(draft.layout, id, 1)}
                      onClick={() => run('下移组件', moveBlock(draft, id, 1))}
                      className="min-h-11 min-w-11 rounded-lg text-[var(--muted)] disabled:opacity-30"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      disabled={selectedForDelete}
                      title={selectedForDelete ? '屏幕至少需要一个组件' : undefined}
                      onClick={() => {
                        const result = run('删除组件', deleteBlock(draft, id))
                        if (result && active) select(null)
                      }}
                      className="min-h-11 rounded-full px-2 text-[11px] text-[var(--danger)] disabled:opacity-30"
                    >
                      删除
                    </button>
                  </div>

                  {active ? (
                    <BlockInspector
                      draft={draft}
                      blockId={id}
                      role={role}
                      onChange={(label, next, mergeKey) => {
                        const result = apply(label, next, mergeKey)
                        if (!result) setLocalError('配置不合法，已保留原来的值')
                      }}
                      onOpError={fail}
                      onSelect={select}
                    />
                  ) : null}
                </li>
              )
            })}
          </ul>

          <div className="mt-3 grid gap-2 rounded-2xl bg-[var(--bg)] p-3 sm:grid-cols-3">
            <label className="text-[11px] text-[var(--muted)]">
              主题
              <select
                value={draft.theme.id}
                onChange={(event) =>
                  run('切换主题', updateDocField(draft, 'themeId', event.target.value))
                }
                className="mt-1 min-h-11 w-full rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-sm text-[var(--text)]"
              >
                {THEMES.map((theme) => (
                  <option key={theme.id} value={theme.id}>
                    {theme.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[11px] text-[var(--muted)]">
              密度
              <select
                value={draft.density}
                onChange={(event) =>
                  run('切换密度', updateDocField(draft, 'density', event.target.value))
                }
                className="mt-1 min-h-11 w-full rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-sm text-[var(--text)]"
              >
                <option value="compact">紧凑</option>
                <option value="comfortable">舒适</option>
                <option value="spacious">宽松</option>
              </select>
            </label>

            <label className="text-[11px] text-[var(--muted)]">
              字号
              <select
                value={String(draft.fontScale)}
                onChange={(event) =>
                  run('调整字号', updateDocField(draft, 'fontScale', Number(event.target.value)))
                }
                className="mt-1 min-h-11 w-full rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-sm text-[var(--text)]"
              >
                {[0.85, 1, 1.15, 1.3, 1.5].map((scale) => (
                  <option key={scale} value={scale}>
                    {Math.round(scale * 100)}%
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
    </section>
  )
}

function BlockInspector({
  draft,
  blockId,
  role,
  onChange,
  onOpError,
  onSelect,
}: {
  draft: ScreenDoc
  blockId: string
  role: LayoutRole
  onChange: (label: string, next: ScreenDoc, mergeKey?: string) => void
  onOpError: (message: string) => void
  onSelect: (blockId: string | null) => void
}) {
  const block = draft.blocks.find((item) => item.id === blockId)
  if (!block) return null
  const manifest = manifestById(block.widget)
  if (!manifest) return null

  const commit = (label: string, next: ReturnType<typeof setBlockSize>, mergeKey?: string) => {
    if (!next.ok) {
      onOpError(next.error)
      return
    }
    onChange(label, next.doc, mergeKey)
  }

  const fields = FIELDS[block.widget] ?? []
  const values: Record<string, WidgetProps[string] | undefined> = {
    ...manifest.defaults,
    ...block.props,
  }

  return (
    <div className="border-t border-[var(--surface)] px-3 pb-3 pt-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] text-[var(--muted)]">
          分区
          <select
            value={role}
            onChange={(event) => {
              const next = moveToRegion(draft, blockId, event.target.value as LayoutRole)
              commit('移到分区', next)
            }}
            className="mt-1 min-h-11 w-full rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-sm text-[var(--text)]"
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option} value={option} disabled={!manifest.roles.includes(option)}>
                {ROLE_LABEL[option]}
                {manifest.roles.includes(option) ? '' : '（不支持）'}
              </option>
            ))}
          </select>
        </label>

        <div className="text-[11px] text-[var(--muted)]">
          尺寸
          <div className="mt-1 flex gap-1">
            {SIZE_OPTIONS.map((size) => {
              const supported = manifest.sizes.includes(size)
              const heroBlocked = size === 'hero' && role !== 'main'
              return (
                <button
                  key={size}
                  type="button"
                  disabled={!supported || heroBlocked}
                  aria-pressed={block.size === size}
                  title={heroBlocked ? 'hero 只能放在主区域' : undefined}
                  onClick={() => commit('调整尺寸', setBlockSize(draft, blockId, size))}
                  className={`min-h-11 flex-1 rounded-lg text-[11px] ${
                    block.size === size
                      ? 'bg-[var(--accent)] text-[var(--bg)]'
                      : 'border border-[var(--surface)] text-[var(--muted)]'
                  } disabled:opacity-30`}
                >
                  {SIZE_LABEL[size]}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {fields.length > 0 ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {fields.map((field) => (
            <Field
              key={field.key}
              field={field}
              value={values[field.key]}
              onChange={(value) => {
                const next = updateBlockProps(draft, blockId, { [field.key]: value })
                commit(`配置${manifest.title}`, next, `props:${blockId}:${field.key}`)
              }}
            />
          ))}
        </div>
      ) : null}

      <WidgetDataEditor block={block} />

      <button
        type="button"
        onClick={() => onSelect(null)}
        className="mt-3 min-h-11 w-full rounded-full border border-[var(--bg)] text-[11px] text-[var(--muted)]"
      >
        收起
      </button>
    </div>
  )
}
