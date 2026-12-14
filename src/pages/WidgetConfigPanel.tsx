import { useEffect, useRef, useState } from 'react'
import type { BlockInstance, SizeClass, WidgetProps } from '../core/spec/types'
import { localDateKey } from '../core/dates'
import { formatMinute } from '../core/agenda'
import { notebookIndicator, paginateText, NOTEBOOK_AUTOSAVE_MS } from '../core/notebook'
import { CITIES } from '../core/weather'
import { manifestById } from '../core/widgets/manifests'
import { isMemoryMode } from '../data/client/idb'
import {
  importAlbumPhotos,
  removeAlbumAsset,
  useAlbumAssets,
  useThumbUrls,
} from '../data/client/albums'
import { useCalendarEvents } from '../data/client/calendarEvents'
import { useNotebook } from '../data/client/notebooks'
import { useTodos } from '../data/client/todos'
import { useDocStore } from '../stores/docStore'

const WIDGET_ORDER = [
  'clock',
  'album',
  'board',
  'todo',
  'calendar',
  'notebook',
  'agenda',
  'weather',
  'timer',
  'daily-quote',
] as const

type FieldKind = 'text' | 'number' | 'toggle' | 'select' | 'textarea'

interface FieldDef {
  key: string
  label: string
  kind: FieldKind
  options?: Array<{ value: string; label: string }>
  min?: number
  max?: number
  maxLength?: number
  /** select 的 0/1 需要转回数字，避免 zod 拒绝字符串。 */
  numeric?: boolean
}

const FIELDS: Record<string, FieldDef[]> = {
  clock: [
    {
      key: 'format',
      label: '时间格式',
      kind: 'select',
      options: [
        { value: 'auto', label: '自动（HH:mm）' },
        { value: 'HH:mm', label: 'HH:mm' },
        { value: 'HH:mm:ss', label: 'HH:mm:ss（仅高配）' },
      ],
    },
    { key: 'showDate', label: '显示日期', kind: 'toggle' },
    { key: 'showWeekday', label: '显示星期', kind: 'toggle' },
    { key: 'hour12', label: '12 小时制', kind: 'toggle' },
    { key: 'timeZone', label: '时区（如 Asia/Shanghai）', kind: 'text', maxLength: 40 },
    { key: 'label', label: '时间前标签', kind: 'text', maxLength: 12 },
    {
      key: 'emphasize',
      label: '主次',
      kind: 'select',
      options: [
        { value: 'time', label: '时间为主' },
        { value: 'date', label: '日期为主' },
      ],
    },
  ],
  album: [
    {
      key: 'mode',
      label: '模式',
      kind: 'select',
      options: [
        { value: 'single', label: '单张' },
        { value: 'carousel', label: '轮播' },
      ],
    },
    { key: 'intervalSec', label: '轮播间隔（秒）', kind: 'number', min: 5, max: 3600 },
    {
      key: 'order',
      label: '顺序',
      kind: 'select',
      options: [
        { value: 'sequential', label: '顺序' },
        { value: 'shuffle', label: '每轮洗牌' },
      ],
    },
    {
      key: 'fit',
      label: '适配',
      kind: 'select',
      options: [
        { value: 'cover', label: '裁切填满' },
        { value: 'contain', label: '完整显示' },
      ],
    },
    { key: 'showCaption', label: '显示说明', kind: 'toggle' },
    {
      key: 'transition',
      label: '过渡',
      kind: 'select',
      options: [
        { value: 'fade', label: '淡入' },
        { value: 'none', label: '无' },
      ],
    },
    {
      key: 'frame',
      label: '边框',
      kind: 'select',
      options: [
        { value: 'none', label: '无' },
        { value: 'hairline', label: '细线' },
      ],
    },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  board: [
    {
      key: 'source',
      label: '内容来源',
      kind: 'select',
      options: [
        { value: 'static', label: '固定一句话' },
        { value: 'feed', label: '空间留言' },
      ],
    },
    { key: 'text', label: '一句话', kind: 'textarea', maxLength: 60 },
    { key: 'title', label: '小标题', kind: 'text', maxLength: 12 },
    { key: 'maxItems', label: '轮播条数', kind: 'number', min: 1, max: 5 },
    { key: 'rotateSec', label: '轮播间隔（秒）', kind: 'number', min: 5, max: 3600 },
    {
      key: 'order',
      label: '排序',
      kind: 'select',
      options: [
        { value: 'score', label: '按评分' },
        { value: 'latest', label: '按最新' },
      ],
    },
    { key: 'showMeta', label: '显示作者/时间', kind: 'toggle' },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  todo: [
    {
      key: 'view',
      label: '视图',
      kind: 'select',
      options: [
        { value: 'today', label: '今天' },
        { value: 'all', label: '全部' },
      ],
    },
    {
      key: 'groupBy',
      label: '分组',
      kind: 'select',
      options: [
        { value: 'none', label: '不分组' },
        { value: 'group', label: '按分组' },
      ],
    },
    { key: 'showDone', label: '显示已完成', kind: 'toggle' },
    { key: 'showCount', label: '显示完成计数', kind: 'toggle' },
    { key: 'maxVisible', label: '最多可见条数', kind: 'number', min: 3, max: 20 },
    { key: 'allowCheck', label: '屏端可勾选', kind: 'toggle' },
    {
      key: 'sort',
      label: '排序',
      kind: 'select',
      options: [
        { value: 'manual', label: '手动' },
        { value: 'due', label: '按截止' },
        { value: 'created', label: '按创建' },
      ],
    },
    { key: 'showDue', label: '显示截止徽标', kind: 'toggle' },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  calendar: [
    {
      key: 'source',
      label: '事件来源',
      kind: 'select',
      options: [
        { value: 'events', label: '显示事件点' },
        { value: 'none', label: '只画日期' },
      ],
    },
    { key: 'month', label: '固定月份（YYYY-MM，留空跟随）', kind: 'text', maxLength: 7 },
    {
      key: 'firstDayOfWeek',
      label: '每周起始',
      kind: 'select',
      numeric: true,
      options: [
        { value: '1', label: '周一' },
        { value: '0', label: '周日' },
      ],
    },
    { key: 'showAdjacentDays', label: '显示补位日期', kind: 'toggle' },
    { key: 'showWeekNumbers', label: '显示周数', kind: 'toggle' },
    { key: 'showEventDots', label: '显示事件点', kind: 'toggle' },
    { key: 'maxDotsPerDay', label: '每日最多圆点', kind: 'number', min: 1, max: 3 },
    { key: 'highlightToday', label: '高亮今天', kind: 'toggle' },
    { key: 'allowPaging', label: '屏端可切月', kind: 'toggle' },
    {
      key: 'weekdayFormat',
      label: '表头',
      kind: 'select',
      options: [
        { value: 'short', label: '显示' },
        { value: 'none', label: '隐藏' },
      ],
    },
  ],
  notebook: [
    {
      key: 'mode',
      label: '模式',
      kind: 'select',
      options: [
        { value: 'page', label: '只读当前页' },
        { value: 'flip', label: '可翻页' },
      ],
    },
    { key: 'pageSize', label: '每页字数', kind: 'number', min: 200, max: 2000 },
    { key: 'showPageIndicator', label: '显示页码', kind: 'toggle' },
    { key: 'showTitle', label: '显示标题', kind: 'toggle' },
    { key: 'title', label: '标题', kind: 'text', maxLength: 20 },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  agenda: [
    {
      key: 'view',
      label: '视图',
      kind: 'select',
      options: [
        { value: 'day', label: '日视图' },
        { value: 'week', label: '周视图' },
      ],
    },
    { key: 'date', label: '固定日期（留空跟随今天）', kind: 'text', maxLength: 10 },
    { key: 'days', label: '周视图天数', kind: 'number', min: 1, max: 7 },
    {
      key: 'range',
      label: '时间范围',
      kind: 'select',
      options: [
        { value: 'auto', label: '按日程自动' },
        { value: 'workday', label: '07:00–22:00' },
        { value: 'full', label: '全天' },
      ],
    },
    { key: 'showAllDay', label: '显示全天事件', kind: 'toggle' },
    { key: 'showNowLine', label: '显示当前时间线', kind: 'toggle' },
    { key: 'maxItems', label: '最多条数', kind: 'number', min: 3, max: 20 },
    { key: 'hour12', label: '12 小时制', kind: 'toggle' },
    { key: 'showTimeRange', label: '显示时间段', kind: 'toggle' },
    { key: 'title', label: '小标题', kind: 'text', maxLength: 12 },
    { key: 'allowPaging', label: '屏端可切日/周', kind: 'toggle' },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  weather: [
    {
      key: 'cityId',
      label: '城市（内置表，不使用定位）',
      kind: 'select',
      options: [{ value: '', label: '未选择' }, ...CITIES.map((city) => ({ value: city.id, label: city.name }))],
    },
    {
      key: 'days',
      label: '预报天数',
      kind: 'select',
      options: [
        { value: '3', label: '当前 + 未来 2 天' },
        { value: '1', label: '只看当前' },
      ],
    },
    { key: 'showForecast', label: '显示预报', kind: 'toggle' },
    { key: 'showHumidity', label: '显示湿度', kind: 'toggle' },
    { key: 'showWind', label: '显示风速', kind: 'toggle' },
    { key: 'showUpdated', label: '显示更新时间', kind: 'toggle' },
    { key: 'refreshSec', label: '刷新间隔（秒）', kind: 'number', min: 300, max: 3600 },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  timer: [
    {
      key: 'mode',
      label: '模式',
      kind: 'select',
      options: [
        { value: 'countdown', label: '单次倒计时' },
        { value: 'pomodoro', label: '番茄钟' },
      ],
    },
    { key: 'durationSec', label: '倒计时时长（秒）', kind: 'number', min: 60, max: 86400 },
    { key: 'focusSec', label: '专注时长（秒）', kind: 'number', min: 60, max: 7200 },
    { key: 'breakSec', label: '短休息（秒）', kind: 'number', min: 60, max: 1800 },
    { key: 'longBreakSec', label: '长休息（秒）', kind: 'number', min: 60, max: 3600 },
    { key: 'rounds', label: '几轮后长休息', kind: 'number', min: 1, max: 12 },
    { key: 'autoNext', label: '自动进入下一阶段', kind: 'toggle' },
    { key: 'showProgress', label: '显示进度条', kind: 'toggle' },
    { key: 'label', label: '阶段标签', kind: 'text', maxLength: 12 },
    { key: 'idleText', label: '未开始提示', kind: 'text', maxLength: 16 },
  ],
  'daily-quote': [
    {
      key: 'libraryId',
      label: '句库',
      kind: 'select',
      options: [
        { value: 'default', label: '日常' },
        { value: 'calm', label: '安静' },
        { value: 'work', label: '工作' },
        { value: 'custom', label: '自定义' },
      ],
    },
    {
      key: 'mode',
      label: '模式',
      kind: 'select',
      options: [
        { value: 'daily', label: '每日轮换' },
        { value: 'fixed', label: '固定一句' },
      ],
    },
    { key: 'text', label: '自定义句子（固定模式优先）', kind: 'textarea', maxLength: 60 },
    { key: 'showAuthor', label: '显示出处', kind: 'toggle' },
    { key: 'showDate', label: '显示日期', kind: 'toggle' },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
}

export function WidgetConfigPanel() {
  const doc = useDocStore((state) => state.doc)
  const error = useDocStore((state) => state.error)
  const ensureDoc = useDocStore((state) => state.ensureDoc)
  const addWidget = useDocStore((state) => state.addWidget)
  const removeBlock = useDocStore((state) => state.removeBlock)
  const updateProps = useDocStore((state) => state.updateProps)
  const updateSize = useDocStore((state) => state.updateSize)
  const reset = useDocStore((state) => state.reset)
  const clearError = useDocStore((state) => state.clearError)

  return (
    <section className="rounded-3xl bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.18em] text-[var(--muted)]">屏幕组件</p>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
            {doc ? '改动会立即保存并同步到屏端' : '当前是旧版屏；开始编辑后会保留现有内容'}
          </p>
        </div>
        {doc ? (
          <button
            type="button"
            onClick={reset}
            className="min-h-8 shrink-0 rounded-full border border-[var(--bg)] px-3 text-[11px] text-[var(--muted)]"
          >
            恢复旧版屏
          </button>
        ) : (
          <button
            type="button"
            onClick={ensureDoc}
            className="min-h-8 shrink-0 rounded-full bg-[var(--accent)] px-3 text-[11px] font-medium text-[var(--bg)]"
          >
            开始编辑
          </button>
        )}
      </div>

      {error ? (
        <button
          type="button"
          onClick={clearError}
          className="mt-3 w-full rounded-xl bg-[var(--bg)] px-3 py-2 text-left text-[11px] leading-relaxed text-[var(--danger)]"
        >
          {error} · 点此关闭
        </button>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        {WIDGET_ORDER.map((widget) => {
          const manifest = manifestById(widget)
          if (!manifest) return null
          return (
            <button
              key={widget}
              type="button"
              onClick={() => addWidget(widget)}
              className="min-h-9 rounded-full border border-[var(--bg)] px-3 text-xs text-[var(--text)]"
            >
              + {manifest.title}
            </button>
          )
        })}
      </div>

      {isMemoryMode() ? (
        <p className="mt-2 text-[11px] text-[var(--warn)]">
          本机存储不可用：本次修改不会保存。
        </p>
      ) : null}

      {doc ? (
        <div className="mt-4 space-y-3">
          {doc.blocks.map((block) => (
            <BlockCard
              key={block.id}
              block={block}
              onRemove={() => removeBlock(block.id)}
              onSize={(size) => updateSize(block.id, size)}
              onProps={(patch) => updateProps(block.id, patch)}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}

function BlockCard({
  block,
  onRemove,
  onSize,
  onProps,
}: {
  block: BlockInstance
  onRemove: () => void
  onSize: (size: SizeClass) => void
  onProps: (patch: WidgetProps) => void
}) {
  const manifest = manifestById(block.widget)
  if (!manifest) return null
  const fields = FIELDS[block.widget] ?? []
  const values: Record<string, WidgetProps[string] | undefined> = {
    ...manifest.defaults,
    ...block.props,
  }

  return (
    <article className="rounded-2xl bg-[var(--bg)] p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm">{manifest.title}</p>
        <div className="flex items-center gap-2">
          <select
            aria-label={`${manifest.title} 尺寸`}
            value={block.size ?? 'md'}
            onChange={(event) => onSize(event.target.value as SizeClass)}
            className="min-h-8 rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-[11px] text-[var(--text)]"
          >
            {manifest.sizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onRemove}
            className="min-h-8 rounded-full px-2 text-[11px] text-[var(--danger)]"
          >
            删除
          </button>
        </div>
      </div>

      {fields.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {fields.map((field) => (
            <Field
              key={field.key}
              field={field}
              value={values[field.key]}
              onChange={(value) => onProps({ [field.key]: value })}
            />
          ))}
        </div>
      ) : null}

      <DataEditor block={block} />
    </article>
  )
}

function Field({
  field,
  value,
  onChange,
}: {
  field: FieldDef
  value: WidgetProps[string] | undefined
  onChange: (value: string | number | boolean) => void
}) {
  const label = <span className="text-[11px] text-[var(--muted)]">{field.label}</span>
  const inputClass =
    'mt-1 min-h-9 w-full rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]'

  if (field.kind === 'toggle') {
    return (
      <label className="flex min-h-9 items-center gap-2 text-sm text-[var(--text)]">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
          className="size-4 accent-[var(--accent)]"
        />
        {field.label}
      </label>
    )
  }

  if (field.kind === 'select') {
    return (
      <label className="block">
        {label}
        <select
          value={String(value ?? '')}
          onChange={(event) =>
            onChange(field.numeric ? Number(event.target.value) : event.target.value)
          }
          className={inputClass}
        >
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    )
  }

  if (field.kind === 'number') {
    return (
      <label className="block">
        {label}
        <input
          type="number"
          value={typeof value === 'number' ? value : Number(value ?? field.min ?? 0)}
          min={field.min}
          max={field.max}
          onChange={(event) => {
            const next = Number(event.target.value)
            if (Number.isFinite(next)) onChange(next)
          }}
          className={inputClass}
        />
      </label>
    )
  }

  if (field.kind === 'textarea') {
    return (
      <label className="block sm:col-span-2">
        {label}
        <textarea
          value={String(value ?? '')}
          maxLength={field.maxLength}
          rows={3}
          onChange={(event) => onChange(event.target.value)}
          className={`${inputClass} resize-none`}
        />
        <span className="mt-1 block text-right text-[10px] text-[var(--muted)]">
          {String(value ?? '').length}/{field.maxLength ?? 60}
        </span>
      </label>
    )
  }

  return (
    <label className="block">
      {label}
      <input
        type="text"
        value={String(value ?? '')}
        maxLength={field.maxLength}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </label>
  )
}

function DataEditor({ block }: { block: BlockInstance }) {
  if (block.widget === 'album') {
    return <AlbumDataEditor albumId={String(block.props.albumId ?? 'default')} />
  }
  if (block.widget === 'todo') {
    return <TodoDataEditor listId={String(block.props.listId ?? 'default')} />
  }
  if (block.widget === 'notebook') {
    return (
      <NotebookDataEditor
        notebookId={String(block.props.notebookId ?? 'default')}
        title={String(block.props.title ?? '')}
        pageSize={Number(block.props.pageSize ?? 600)}
      />
    )
  }
  if (block.widget === 'calendar' || block.widget === 'agenda') {
    return <CalendarDataEditor />
  }
  if (block.widget === 'timer') {
    return (
      <div className="mt-3 border-t border-[var(--surface)] pt-3 text-[11px] leading-relaxed text-[var(--muted)]">
        计时需在屏端点击开始/暂停；控制端只改配置，不远程启动。
      </div>
    )
  }
  if (block.widget === 'weather') {
    return (
      <div className="mt-3 border-t border-[var(--surface)] pt-3 text-[11px] leading-relaxed text-[var(--muted)]">
        只使用内置城市表，不读取定位；网络不可用时显示缓存或空态。
      </div>
    )
  }
  if (block.widget === 'daily-quote') {
    return (
      <div className="mt-3 border-t border-[var(--surface)] pt-3 text-[11px] leading-relaxed text-[var(--muted)]">
        句子来自本机内置句库，不联网、不调用模型。
      </div>
    )
  }
  return null
}

function AlbumDataEditor({ albumId }: { albumId: string }) {
  const { assets, status, persistent } = useAlbumAssets(albumId)
  const thumbs = useThumbUrls(assets)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  return (
    <div className="mt-3 border-t border-[var(--surface)] pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-[var(--muted)]">本机照片 · {assets.length} 张</p>
        <label className="min-h-8 cursor-pointer rounded-full bg-[var(--accent)] px-3 text-[11px] font-medium leading-8 text-[var(--bg)]">
          {busy ? '导入中…' : '选择照片'}
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            disabled={busy}
            onChange={async (event) => {
              const files = Array.from(event.target.files ?? [])
              event.target.value = ''
              if (files.length === 0) return
              setBusy(true)
              const result = await importAlbumPhotos(albumId, files)
              setBusy(false)
              setNotice(
                result.failed > 0
                  ? `导入 ${result.imported} 张，${result.failed} 张失败`
                  : `已导入 ${result.imported} 张`,
              )
            }}
          />
        </label>
      </div>

      {!persistent ? (
        <p className="mt-2 text-[10px] text-[var(--warn)]">存储不可用，照片只在本次会话。</p>
      ) : null}
      {notice ? <p className="mt-1 text-[10px] text-[var(--muted)]">{notice}</p> : null}
      {status === 'error' ? (
        <p className="mt-2 text-[10px] text-[var(--danger)]">读取照片失败。</p>
      ) : null}

      <div className="mt-2 grid grid-cols-4 gap-2">
        {assets.map((asset) => (
          <button
            key={asset.id}
            type="button"
            onClick={() => void removeAlbumAsset(albumId, asset.id)}
            className="relative aspect-square overflow-hidden rounded-lg bg-[var(--surface)]"
            aria-label={`删除 ${asset.name}`}
          >
            {thumbs[asset.id] ? (
              <img src={thumbs[asset.id]} alt="" className="h-full w-full object-cover" />
            ) : null}
          </button>
        ))}
      </div>
      {assets.length === 0 && status === 'ready' ? (
        <p className="mt-2 text-[10px] text-[var(--muted)]">还没有照片。</p>
      ) : null}
    </div>
  )
}

function TodoDataEditor({ listId }: { listId: string }) {
  const { items, status, add, remove } = useTodos(listId)
  const [draft, setDraft] = useState('')

  return (
    <div className="mt-3 border-t border-[var(--surface)] pt-3">
      <div className="flex gap-2">
        <input
          value={draft}
          maxLength={40}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="添加一条待办"
          className="min-h-9 flex-1 rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          disabled={!draft.trim()}
          onClick={async () => {
            await add(draft)
            setDraft('')
          }}
          className="min-h-9 rounded-full bg-[var(--accent)] px-3 text-[11px] font-medium text-[var(--bg)] disabled:opacity-40"
        >
          添加
        </button>
      </div>

      {status === 'error' ? (
        <p className="mt-2 text-[10px] text-[var(--danger)]">读取待办失败。</p>
      ) : null}

      <ul className="mt-2 space-y-1">
        {items.slice(0, 10).map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
            <span className={item.done ? 'text-[var(--muted)] line-through' : ''}>
              {item.text.slice(0, 40)}
            </span>
            <button
              type="button"
              onClick={() => void remove(item.id)}
              className="text-[10px] text-[var(--danger)]"
            >
              删除
            </button>
          </li>
        ))}
      </ul>
      {items.length > 10 ? (
        <p className="mt-1 text-[10px] text-[var(--muted)]">还有 {items.length - 10} 条…</p>
      ) : null}
    </div>
  )
}

function timeToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return hour * 60 + minute
}

function CalendarDataEditor() {
  const { events, status, add, remove } = useCalendarEvents()
  const [date, setDate] = useState(() => localDateKey(Date.now()))
  const [title, setTitle] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')

  const startMin = start ? (timeToMinutes(start) ?? undefined) : undefined
  const endMin = end ? (timeToMinutes(end) ?? undefined) : undefined
  const oneSided = (start === '') !== (end === '')
  const invalidRange =
    startMin !== undefined && endMin !== undefined && endMin <= startMin
  const timeError = oneSided
    ? '开始与结束时间需要同时填写'
    : invalidRange
      ? '结束时间需要晚于开始时间'
      : ''
  const canAdd = title.trim().length > 0 && !timeError

  return (
    <div className="mt-3 border-t border-[var(--surface)] pt-3">
      <div className="flex flex-wrap gap-2">
        <input
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="min-h-9 rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
        />
        <input
          value={title}
          maxLength={20}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="事件标题"
          className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
        />
        <input
          type="time"
          value={start}
          onChange={(event) => setStart(event.target.value)}
          aria-label="开始时间（留空为全天）"
          className="min-h-9 rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
        />
        <input
          type="time"
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          aria-label="结束时间（留空为全天）"
          className="min-h-9 rounded-lg border border-[var(--surface)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
        />
        <button
          type="button"
          disabled={!canAdd}
          onClick={async () => {
            if (startMin === undefined || endMin === undefined) {
              await add(date, title)
            } else {
              await add(date, title, startMin, endMin)
            }
            setTitle('')
          }}
          className="min-h-9 rounded-full bg-[var(--accent)] px-3 text-[11px] font-medium text-[var(--bg)] disabled:opacity-40"
        >
          添加
        </button>
      </div>

      {timeError ? <p className="mt-1 text-[10px] text-[var(--danger)]">{timeError}</p> : null}
      <p className="mt-1 text-[10px] text-[var(--muted)]">
        日历与日程共用同一份事件；留空时间即为全天。
      </p>

      {status === 'error' ? (
        <p className="mt-2 text-[10px] text-[var(--danger)]">读取日历失败。</p>
      ) : null}

      <ul className="mt-2 space-y-1">
        {events.slice(0, 8).map((event) => (
          <li key={event.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate">
              {event.date} ·{' '}
              {event.startMin === undefined
                ? '全天'
                : `${formatMinute(event.startMin, false)}${
                    event.endMin === undefined ? '' : `–${formatMinute(event.endMin, false)}`
                  }`}{' '}
              · {event.title}
            </span>
            <button
              type="button"
              onClick={() => void remove(event.id)}
              className="shrink-0 text-[10px] text-[var(--danger)]"
            >
              删除
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function NotebookDataEditor({
  notebookId,
  title,
  pageSize,
}: {
  notebookId: string
  title: string
  pageSize: number
}) {
  const { text, status, save } = useNotebook(notebookId, title)
  const [draft, setDraft] = useState('')
  const [loaded, setLoaded] = useState(false)
  const latest = useRef({ draft: '', title })

  useEffect(() => {
    if (status !== 'ready' || loaded) return
    setDraft(text)
    latest.current = { draft: text, title }
    setLoaded(true)
  }, [loaded, status, text, title])

  useEffect(() => {
    latest.current = { draft, title }
  }, [draft, title])

  useEffect(() => {
    if (!loaded) return
    const timer = setTimeout(() => {
      void save(latest.current.draft, latest.current.title)
    }, NOTEBOOK_AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [draft, loaded, save])

  useEffect(() => {
    const flush = () => {
      if (!loaded) return
      void save(latest.current.draft, latest.current.title)
    }
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [loaded, save])

  const pages = paginateText(draft, pageSize)

  return (
    <div className="mt-3 border-t border-[var(--surface)] pt-3">
      <textarea
        value={draft}
        maxLength={20_000}
        rows={6}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="在这里写下正文；只保存在本机"
        className="w-full resize-y rounded-lg border border-[var(--surface)] bg-[var(--bg)] p-2 text-sm leading-relaxed text-[var(--text)] outline-none focus:border-[var(--accent)]"
      />
      <div className="mt-1 flex justify-between text-[10px] text-[var(--muted)]">
        <span>{draft.length}/20000 字</span>
        <span>{notebookIndicator(0, pages.length) || '空白'}</span>
      </div>
      {status === 'error' ? (
        <p className="mt-1 text-[10px] text-[var(--danger)]">读取记事本失败。</p>
      ) : null}
    </div>
  )
}
