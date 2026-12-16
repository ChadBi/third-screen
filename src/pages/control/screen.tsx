import { useMemo, useState } from 'react'
import type { LayoutRole, SizeClass, WidgetProps } from '../../core/spec/types'
import { canMoveBlock, orderedBlockRefs } from '../../core/layout/edit'
import { collectBlockRoles } from '../../core/spec/validate'
import {
  addBlock,
  deleteBlock,
  moveBlock,
  moveToRegion,
  setBlockSize,
  updateBlockProps,
  updateDocField,
} from '../../core/editor/ops'
import { THEMES } from '../../core/theme/themes'
import { WIDGET_MANIFESTS, manifestById } from '../../core/widgets/manifests'
import { boardFeedItems } from '../../core/board'
import { useClockNow } from '../../renderer/clock-source'
import type { WidgetRuntime } from '../../renderer/runtime'
import { useDocStore } from '../../stores/docStore'
import { useEditorStore } from '../../stores/editorStore'
import { useDeviceStore } from '../../stores/deviceStore'
import { useSpaceStore } from '../../stores/spaceStore'
import { navigate } from '../../app/router'
import { useControlNav } from '../../app/control-nav'
import { useApplyDraft, useDraftDirty, useScreenDraft } from './hooks'
import { PreviewFrame } from './preview'
import {
  DATA_PAGE_TITLE,
  FIELDS,
  Field,
  WidgetDataEditor,
  hasDataEditor,
  PRIVATE_WIDGETS,
} from './widget-data'
import {
  Card,
  ConfirmBar,
  Content,
  ErrorState,
  Fold,
  Icon,
  IconButton,
  InlineNotice,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SectionTitle,
  Segmented,
  TextButton,
  cx,
} from './ui'

const ROLE_LABEL: Record<LayoutRole, string> = {
  header: '顶部',
  main: '主区',
  aside: '侧栏',
  ticker: '滚动',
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

const WIDGET_GROUPS: Array<{ id: string; name: string; widgets: string[] }> = [
  { id: 'time', name: '时间', widgets: ['clock', 'countdown', 'timer', 'daily-quote'] },
  { id: 'info', name: '信息', widgets: ['weather', 'presence', 'metric', 'qr', 'board', 'note'] },
  {
    id: 'content',
    name: '内容',
    widgets: ['todo', 'calendar', 'agenda', 'list', 'notebook', 'chat-wall'],
  },
  { id: 'media', name: '媒体', widgets: ['album', 'photo-wall', 'image', 'drawing', 'voice-note'] },
]

function usePreviewRuntime() {
  const space = useSpaceStore((state) => state.space)
  const events = useSpaceStore((state) => state.events)
  const lowPower = useDeviceStore((state) => state.lowPower)
  const now = useClockNow()
  const feed = useMemo(
    () =>
      space ? boardFeedItems(events, space.members, { order: 'latest', now, limit: 200 }) : [],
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
    }),
    [feed, lowPower, now],
  )
  return { runtime, lowPower }
}

export function ScreenCanvasPage({
  spaceId,
  drawerBlockId,
}: {
  spaceId: string
  /** ≥1024 时组件配置走右侧抽屉，画布保持可见（走查 P1-7）。 */
  drawerBlockId?: string
}) {
  const { draft, ensureDoc } = useScreenDraft()
  const dirty = useDraftDirty()
  const applyDraft = useApplyDraft()
  const { requestLeave } = useControlNav()

  const selectedId = useEditorStore((state) => state.selectedId)
  const select = useEditorStore((state) => state.select)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)
  const undoCount = useEditorStore((state) => state.undoStack.length)
  const redoCount = useEditorStore((state) => state.redoStack.length)
  const discard = useEditorStore((state) => state.discard)
  const editorError = useEditorStore((state) => state.error)
  const docError = useDocStore((state) => state.error)
  const clearEditorError = useEditorStore((state) => state.clearError)
  const clearDocError = useDocStore((state) => state.clearError)

  const { runtime, lowPower } = usePreviewRuntime()
  const [menu, setMenu] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const refs = draft ? orderedBlockRefs(draft.layout) : []
  const roles = draft ? collectBlockRoles(draft.layout) : new Map<string, LayoutRole>()
  const cost2 = (draft?.blocks ?? []).filter(
    (block) => manifestById(block.widget)?.perf.cost === 2,
  ).length
  const cost3 = (draft?.blocks ?? []).filter(
    (block) => manifestById(block.widget)?.perf.cost === 3,
  ).length

  const run = (label: string, result: ReturnType<typeof addBlock>) => {
    if (!result.ok) {
      setLocalError(result.error)
      return null
    }
    setLocalError(null)
    if (!useEditorStore.getState().apply(label, result.doc)) {
      setLocalError('配置不合法，已保留原来的值')
      return null
    }
    return result
  }

  const back = () => requestLeave(`/s/${spaceId}`)
  const message = localError ?? editorError ?? docError

  return (
    <div className={drawerBlockId ? 'lg:pr-[480px]' : undefined}>
      <Content>
        <PageHeader
          title="屏幕"
          back={`/s/${spaceId}`}
          onBack={back}
          action={
            dirty ? (
              <PrimaryButton
                onClick={() => {
                  if (!applyDraft()) setLocalError(useDocStore.getState().error ?? '应用失败')
                }}
              >
                应用
              </PrimaryButton>
            ) : (
              <span className="px-2 text-sm text-[var(--muted)]">已保存</span>
            )
          }
        />

        {!draft ? (
          <Card>
            <p className="text-base leading-6">
              当前是旧版屏。开始编辑会保留现有内容并创建一份草稿，点「应用」前屏端不变。
            </p>
            <div className="mt-3">
              <PrimaryButton
                onClick={() => {
                  if (!ensureDoc()) setLocalError('无法创建草稿，请检查本机存储')
                }}
              >
                开始编辑
              </PrimaryButton>
            </div>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
            <div className="sticky top-[52px] z-10 -mx-4 order-1 bg-[var(--bg)] px-4 pb-2 pt-2 lg:static lg:order-2 lg:mx-0 lg:px-0 lg:pt-0">
              <PreviewFrame
                doc={draft}
                perfTier={lowPower ? 'low' : 'high'}
                showPresent
                runtime={runtime}
                label="9:16 预览"
                className="mx-auto w-full max-w-[240px] lg:max-w-none"
              />
              <p className="mt-1 text-center text-xs leading-4 text-[var(--muted)]">9:16 预览</p>

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  <IconButton
                    label="撤销"
                    icon="retry"
                    onClick={() => undo()}
                    className={cx(undoCount === 0 && 'opacity-30')}
                  />
                  <IconButton
                    label="重做"
                    icon="retry"
                    onClick={() => redo()}
                    className={cx('scale-x-[-1]', redoCount === 0 && 'opacity-30')}
                  />
                </div>
                <a
                  href="/display"
                  target="_blank"
                  rel="noreferrer"
                  className="hidden min-h-11 items-center gap-1 rounded-xl px-2 text-sm text-[var(--muted)] lg:inline-flex"
                >
                  屏端预览
                  <Icon name="external" size={16} />
                </a>
              </div>

              {dirty ? (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--surface)] px-3 py-2">
                  <span className="text-xs text-[var(--muted)]">有未应用的修改</span>
                  <TextButton onClick={discard}>放弃</TextButton>
                </div>
              ) : null}
            </div>

            <div className="order-2 lg:order-1">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-base text-[var(--text)]">组件 {refs.length}</p>
                <p className="text-xs text-[var(--muted)]">
                  中成本 {cost2}/3 · 重成本 {cost3}/1
                </p>
              </div>

              <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl bg-[var(--surface)]">
                {refs.map((id, index) => {
                  const block = draft.blocks.find((item) => item.id === id)
                  if (!block) return null
                  const manifest = manifestById(block.widget)
                  if (!manifest) return null
                  const role = roles.get(id) ?? 'main'
                  const active = selectedId === id
                  const onlyOne = refs.length <= 1
                  const canUp = canMoveBlock(draft.layout, id, -1)
                  const canDown = canMoveBlock(draft.layout, id, 1)

                  return (
                    <li key={id}>
                      <div className="flex min-h-16 items-center gap-1 pl-3">
                        <button
                          type="button"
                          onClick={() => {
                            select(id)
                            navigate(`/s/${spaceId}/screen/${id}`)
                          }}
                          aria-expanded={active}
                          className="min-w-0 flex-1 py-2 pr-1 text-left"
                        >
                          <span className="block truncate text-base text-[var(--text)]">
                            {index + 1}. {manifest.title}
                          </span>
                          <span className="mt-0.5 block text-xs text-[var(--muted)]">
                            {ROLE_LABEL[role]} · {SIZE_LABEL[block.size ?? 'md']}
                          </span>
                        </button>
                        {/* 走查 P1-3：原来的拖柄图标不可拖，改成直白的上移/下移，热区各 44px。 */}
                        <IconButton
                          label={`上移${manifest.title}`}
                          icon="up"
                          disabled={!canUp}
                          onClick={() => run('上移组件', moveBlock(draft, id, -1))}
                        />
                        <IconButton
                          label={`下移${manifest.title}`}
                          icon="down"
                          disabled={!canDown}
                          onClick={() => run('下移组件', moveBlock(draft, id, 1))}
                        />
                        <IconButton
                          label={`${manifest.title}更多操作`}
                          icon="more"
                          onClick={() => setMenu(menu === id ? null : id)}
                        />
                      </div>

                      {menu === id ? (
                        <div className="flex items-center justify-end border-t border-[var(--border)] px-2 py-1">
                          <TextButton
                            danger
                            disabled={onlyOne}
                            onClick={() => {
                              const result = run('删除组件', deleteBlock(draft, id))
                              if (result) setMenu(null)
                            }}
                          >
                            删除
                          </TextButton>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>

              <div className="sticky bottom-0 z-10 -mx-4 mt-3 border-t border-[var(--border)] bg-[var(--bg)] px-4 pb-3 pt-2 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-0">
                <SecondaryButton
                  className="w-full"
                  onClick={() => navigate(`/s/${spaceId}/screen/add`)}
                >
                  <Icon name="plus" size={18} />
                  添加组件
                </SecondaryButton>
              </div>

              <div className="mt-4">
                <Fold title="外观" subtitle="主题 · 密度 · 字号">
                  <div className="space-y-3">
                    <div>
                      <p className="mb-1 text-xs text-[var(--muted)]">主题</p>
                      <Segmented
                        label="主题"
                        value={draft.theme.id}
                        scroll
                        options={THEMES.map((theme) => ({ value: theme.id, label: theme.title }))}
                        onChange={(value) =>
                          run('切换主题', updateDocField(draft, 'themeId', value))
                        }
                      />
                    </div>
                    <div>
                      <p className="mb-1 text-xs text-[var(--muted)]">密度</p>
                      <Segmented
                        label="密度"
                        value={draft.density}
                        options={[
                          { value: 'compact', label: '紧凑' },
                          { value: 'comfortable', label: '舒适' },
                          { value: 'spacious', label: '宽松' },
                        ]}
                        onChange={(value) =>
                          run('切换密度', updateDocField(draft, 'density', value))
                        }
                      />
                    </div>
                    <div>
                      <p className="mb-1 text-xs text-[var(--muted)]">字号</p>
                      <Segmented
                        label="字号"
                        value={String(draft.fontScale)}
                        options={[0.85, 1, 1.15, 1.3, 1.5].map((scale) => ({
                          value: String(scale),
                          label: `${Math.round(scale * 100)}%`,
                        }))}
                        onChange={(value) =>
                          run('调整字号', updateDocField(draft, 'fontScale', Number(value)))
                        }
                      />
                    </div>
                  </div>
                </Fold>
              </div>
            </div>
          </div>
        )}

        {message ? (
          <div className="mt-3 flex items-start justify-between gap-3">
            <InlineNotice tone="danger">{message}</InlineNotice>
            <TextButton
              onClick={() => {
                setLocalError(null)
                clearEditorError()
                clearDocError()
              }}
            >
              关闭
            </TextButton>
          </div>
        ) : null}
      </Content>

      {drawerBlockId ? (
        <aside
          aria-label="组件配置"
          className="fixed inset-y-0 right-0 z-20 hidden w-[480px] overflow-y-auto border-l border-[var(--border)] bg-[var(--bg)] lg:block"
        >
          <BlockConfigPage spaceId={spaceId} blockId={drawerBlockId} embedded />
        </aside>
      ) : null}
    </div>
  )
}

export function WidgetLibraryPage({ spaceId }: { spaceId: string }) {
  const { draft, ensureDoc } = useScreenDraft()
  const select = useEditorStore((state) => state.select)
  const [error, setError] = useState<string | null>(null)

  const cost2 = (draft?.blocks ?? []).filter(
    (block) => manifestById(block.widget)?.perf.cost === 2,
  ).length
  const cost3 = (draft?.blocks ?? []).filter(
    (block) => manifestById(block.widget)?.perf.cost === 3,
  ).length

  if (!draft) {
    return (
      <Content>
        <PageHeader title="添加组件" back={`/s/${spaceId}/screen`} />
        <Card>
          <p className="text-base leading-6">还没有草稿。先创建草稿，再添加组件。</p>
          <div className="mt-3">
            <PrimaryButton
              onClick={() => {
                if (!ensureDoc()) setError('无法创建草稿，请检查本机存储')
              }}
            >
              开始编辑
            </PrimaryButton>
          </div>
          {error ? <InlineNotice tone="danger">{error}</InlineNotice> : null}
        </Card>
      </Content>
    )
  }

  const add = (widget: string) => {
    const result = addBlock(draft, widget, useEditorStore.getState().selectedId)
    if (!result.ok) {
      setError(result.error)
      return
    }
    if (
      !useEditorStore.getState().apply(`添加${manifestById(widget)?.title ?? widget}`, result.doc)
    ) {
      setError('配置不合法，未添加')
      return
    }
    if (result.blockId) select(result.blockId)
    navigate(`/s/${spaceId}/screen`)
  }

  return (
    <Content>
      <PageHeader title="添加组件" back={`/s/${spaceId}/screen`} />
      <p className="mb-4 text-xs leading-4 text-[var(--muted)]">
        新组件插入当前选中块之后；成本超限的会置灰。中成本 {cost2}/3 · 重成本 {cost3}/1。
      </p>

      {error ? (
        <div className="mb-3">
          <InlineNotice tone="danger">{error}</InlineNotice>
        </div>
      ) : null}

      <div className="space-y-5">
        {WIDGET_GROUPS.map((group) => {
          const manifests = WIDGET_MANIFESTS.filter(
            (manifest) => manifest.status !== 'deprecated' && group.widgets.includes(manifest.id),
          )
          if (manifests.length === 0) return null
          return (
            <section key={group.id}>
              <SectionTitle>{group.name}</SectionTitle>
              <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl bg-[var(--surface)]">
                {manifests.map((manifest) => {
                  const blocked =
                    (manifest.perf.cost === 3 && cost3 >= 1) ||
                    (manifest.perf.cost === 2 && cost2 >= 3)
                  const costText =
                    manifest.perf.cost === 1 ? '轻' : manifest.perf.cost === 2 ? '中' : '重'
                  return (
                    <button
                      key={manifest.id}
                      type="button"
                      disabled={blocked}
                      onClick={() => add(manifest.id)}
                      className="flex min-h-14 w-full items-center gap-3 px-4 text-left disabled:opacity-40"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-base text-[var(--text)]">{manifest.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                          {blocked ? '成本预算已满' : manifest.ai.when}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--muted)]">
                        成本 {costText}
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </Content>
  )
}

export function BlockConfigPage({
  spaceId,
  blockId,
  embedded = false,
}: {
  spaceId: string
  blockId: string
  /** 桌面抽屉里复用同一份字段，不重复渲染整页顶栏（走查 P1-7）。 */
  embedded?: boolean
}) {
  const { draft } = useScreenDraft()
  const apply = useEditorStore((state) => state.apply)
  const select = useEditorStore((state) => state.select)
  const editorError = useEditorStore((state) => state.error)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const block = draft?.blocks.find((item) => item.id === blockId) ?? null
  const manifest = block ? manifestById(block.widget) : null
  const role = draft && block ? (collectBlockRoles(draft.layout).get(block.id) ?? 'main') : 'main'

  if (!draft || !block || !manifest) {
    const missing = (
      <ErrorState
        title="找不到这个组件"
        description="它可能已被删除，或者链接来自另一块屏。"
        primary={{ label: '回到屏幕', onClick: () => navigate(`/s/${spaceId}/screen`) }}
      />
    )

    // 抽屉里不再渲染第二个顶栏，避免出现两个「返回」。
    if (embedded) {
      return (
        <div className="p-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-xl font-medium leading-7">组件</h2>
            <TextButton onClick={() => navigate(`/s/${spaceId}/screen`)}>完成</TextButton>
          </div>
          {missing}
        </div>
      )
    }

    return (
      <Content>
        <PageHeader title="组件" back={`/s/${spaceId}/screen`} />
        {missing}
      </Content>
    )
  }

  const allFields = FIELDS[block.widget] ?? []
  const primaryFields = allFields.slice(0, 4)
  const advancedFields = allFields.slice(4)
  const values: Record<string, WidgetProps[string] | undefined> = {
    ...manifest.defaults,
    ...block.props,
  }
  const onlyOne = draft.blocks.length <= 1

  // 走查 P1-4：置灰选项没有原因，改成只渲染这个组件真正支持的分区/尺寸，并写清限制。
  const roleOptions = ROLE_OPTIONS.filter((option) => manifest.roles.includes(option))
  const sizeOptions = SIZE_OPTIONS.filter(
    (option) => manifest.sizes.includes(option) && (option !== 'hero' || role === 'main'),
  )
  const roleHint =
    roleOptions.length < ROLE_OPTIONS.length
      ? `只支持 ${roleOptions.map((option) => ROLE_LABEL[option]).join('、')}，其他分区不适用这个组件。`
      : ''
  const sizeHint =
    manifest.sizes.includes('hero') && role !== 'main' ? '「整屏」尺寸只在主区可用。' : ''

  const commit = (label: string, result: ReturnType<typeof setBlockSize>, mergeKey?: string) => {
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(null)
    if (!apply(label, result.doc, mergeKey)) {
      setError(useEditorStore.getState().error ?? '配置不合法，已保留原来的值')
    }
  }

  const body = (
    <>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-base leading-6">
              {manifest.title} · {ROLE_LABEL[role]} · {SIZE_LABEL[block.size ?? 'md']}
            </p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">{manifest.ai.when}</p>
          </div>
          <Icon name="edit" size={20} className="shrink-0 text-[var(--muted)]" />
        </div>
      </Card>

      {primaryFields.length > 0 ? (
        <section>
          <SectionTitle>内容</SectionTitle>
          <Card>
            <div className="space-y-4">
              {primaryFields.map((field) => (
                <Field
                  key={field.key}
                  field={field}
                  value={values[field.key]}
                  onChange={(value) =>
                    commit(
                      `配置${manifest.title}`,
                      updateBlockProps(draft, blockId, { [field.key]: value }),
                      `props:${blockId}:${field.key}`,
                    )
                  }
                />
              ))}
            </div>
          </Card>
        </section>
      ) : null}

      <section>
        <SectionTitle>位置与尺寸</SectionTitle>
        <Card>
          <p className="mb-1 text-xs text-[var(--muted)]">分区</p>
          <Segmented
            label="分区"
            value={role}
            options={roleOptions.map((option) => ({
              value: option,
              label: ROLE_LABEL[option],
            }))}
            onChange={(value) => commit('移到分区', moveToRegion(draft, blockId, value))}
          />
          {roleHint ? (
            <p className="mt-1 text-xs leading-4 text-[var(--muted)]">{roleHint}</p>
          ) : null}
          <p className="mb-1 mt-4 text-xs text-[var(--muted)]">尺寸</p>
          <Segmented
            label="尺寸"
            value={block.size ?? 'md'}
            options={sizeOptions.map((option) => ({
              value: option,
              label: SIZE_LABEL[option],
            }))}
            onChange={(value) => commit('调整尺寸', setBlockSize(draft, blockId, value))}
          />
          {sizeHint ? (
            <p className="mt-1 text-xs leading-4 text-[var(--muted)]">{sizeHint}</p>
          ) : null}
        </Card>
      </section>

      {hasDataEditor(block.widget) ? (
        <section>
          <SectionTitle>数据</SectionTitle>
          <div className="overflow-hidden rounded-2xl bg-[var(--surface)]">
            <button
              type="button"
              onClick={() => navigate(`/s/${spaceId}/screen/${blockId}/data`)}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left"
            >
              <span className="flex-1 text-base">
                管理{DATA_PAGE_TITLE[block.widget] ?? '数据'}
              </span>
              <Icon name="chevron" size={16} className="text-[var(--muted)]" />
            </button>
          </div>
        </section>
      ) : null}

      {advancedFields.length > 0 ? (
        <div className="mt-4">
          <Fold title="高级" subtitle={`其余 ${advancedFields.length} 项字段`}>
            <div className="space-y-4">
              {advancedFields.map((field) => (
                <Field
                  key={field.key}
                  field={field}
                  value={values[field.key]}
                  onChange={(value) =>
                    commit(
                      `配置${manifest.title}`,
                      updateBlockProps(draft, blockId, { [field.key]: value }),
                      `props:${blockId}:${field.key}`,
                    )
                  }
                />
              ))}
            </div>
          </Fold>
        </div>
      ) : null}

      {error || editorError ? (
        <div className="mt-4">
          <InlineNotice tone="danger">{error ?? editorError}</InlineNotice>
        </div>
      ) : null}

      <section className="mt-8">
        <SectionTitle>危险区</SectionTitle>
        {confirmDelete ? (
          <ConfirmBar
            message="删除后这个组件会从屏上移除，可以用撤销找回。"
            confirmLabel="确认删除"
            onConfirm={() => {
              const result = deleteBlock(draft, blockId)
              if (!result.ok) {
                setError(result.error)
                return
              }
              if (!apply('删除组件', result.doc)) return
              select(null)
              navigate(`/s/${spaceId}/screen`)
            }}
            onCancel={() => setConfirmDelete(false)}
          />
        ) : onlyOne ? (
          <p className="text-xs leading-4 text-[var(--muted)]">
            屏幕至少需要一个组件，当前不能删除。
          </p>
        ) : (
          <TextButton danger onClick={() => setConfirmDelete(true)}>
            <Icon name="trash" size={16} />
            删除这个组件
          </TextButton>
        )}
      </section>
    </>
  )

  if (embedded) {
    return (
      <div className="p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="min-w-0 flex-1 truncate text-xl font-medium leading-7">
            {manifest.title}
          </h2>
          <TextButton onClick={() => navigate(`/s/${spaceId}/screen`)}>完成</TextButton>
        </div>
        {body}
      </div>
    )
  }

  return (
    <Content form>
      <PageHeader
        title={manifest.title}
        back={`/s/${spaceId}/screen`}
        action={<TextButton onClick={() => navigate(`/s/${spaceId}/screen`)}>完成</TextButton>}
      />
      {body}
    </Content>
  )
}

export function BlockDataPage({ spaceId, blockId }: { spaceId: string; blockId: string }) {
  const { draft } = useScreenDraft()
  const block = draft?.blocks.find((item) => item.id === blockId) ?? null
  const manifest = block ? manifestById(block.widget) : null

  if (!block || !manifest) {
    return (
      <Content>
        <PageHeader title="数据" back={`/s/${spaceId}/screen/${blockId}`} />
        <ErrorState
          title="找不到这个组件"
          description="它可能已被删除，或者链接来自另一块屏。"
          primary={{ label: '回到屏幕', onClick: () => navigate(`/s/${spaceId}/screen`) }}
        />
      </Content>
    )
  }

  const title = DATA_PAGE_TITLE[block.widget] ?? manifest.title

  return (
    <Content form>
      <PageHeader title={title} back={`/s/${spaceId}/screen/${blockId}`} />
      <Card>
        <WidgetDataEditor block={block} />
      </Card>
      {PRIVATE_WIDGETS.has(block.widget) ? (
        <p className="mt-3 text-xs leading-4 text-[var(--muted)]">
          只存这台设备 · 不同步、不导出、不上云。
        </p>
      ) : (
        <p className="mt-3 text-xs leading-4 text-[var(--muted)]">
          这些数据在空间内同步；private 内容不会下发到屏端。
        </p>
      )}
    </Content>
  )
}
