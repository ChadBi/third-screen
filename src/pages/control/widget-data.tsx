import { useEffect, useRef, useState } from 'react'
import type { BlockInstance, WidgetProps } from '../../core/spec/types'
import { localDateKey } from '../../core/dates'
import { formatMinute } from '../../core/agenda'
import { notebookIndicator, paginateText, NOTEBOOK_AUTOSAVE_MS } from '../../core/notebook'
import { CITIES } from '../../core/weather'
import {
  importAlbumPhotos,
  removeAlbumAsset,
  useAlbumAssets,
  useThumbUrls,
} from '../../data/client/albums'
import { useCalendarEvents } from '../../data/client/calendarEvents'
import { clearDrawing } from '../../data/client/drawings'
import { useNotebook } from '../../data/client/notebooks'
import { usePhotoWallSelection } from '../../data/client/photoWall'
import { useTodos } from '../../data/client/todos'
import { PhotoSendPanel } from '../PhotoSendPanel'
import { Icon, Segmented, Sheet } from './ui'

type FieldKind = 'text' | 'number' | 'toggle' | 'select' | 'textarea'

export interface FieldDef {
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

export const FIELDS: Record<string, FieldDef[]> = {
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
      options: [
        { value: '', label: '未选择' },
        ...CITIES.map((city) => ({ value: city.id, label: city.name })),
      ],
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
  'chat-wall': [
    { key: 'maxMessages', label: '最多条数', kind: 'number', min: 5, max: 50 },
    {
      key: 'filter',
      label: '时间范围',
      kind: 'select',
      options: [
        { value: 'all', label: '全部' },
        { value: 'today', label: '只看今天' },
      ],
    },
    { key: 'showAvatar', label: '显示作者缩写', kind: 'toggle' },
    { key: 'showTime', label: '显示相对时间', kind: 'toggle' },
    { key: 'groupByDay', label: '按日分组', kind: 'toggle' },
    { key: 'autoScroll', label: '新消息滚到底部', kind: 'toggle' },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  drawing: [
    {
      key: 'drawingId',
      label: '画板 id',
      kind: 'text',
      maxLength: 32,
    },
    { key: 'strokeWidth', label: '默认笔宽', kind: 'number', min: 2, max: 12 },
    {
      key: 'color',
      label: '笔迹颜色',
      kind: 'select',
      options: [
        { value: 'accent', label: '强调色' },
        { value: 'text', label: '正文色' },
        { value: 'muted', label: '弱化色' },
      ],
    },
    {
      key: 'background',
      label: '画布底色',
      kind: 'select',
      options: [
        { value: 'surface', label: '卡片' },
        { value: 'bg', label: '背景' },
      ],
    },
    { key: 'allowClearOnDisplay', label: '屏端可清空', kind: 'toggle' },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  'voice-note': [
    { key: 'noteId', label: '语音 id', kind: 'text', maxLength: 32 },
    { key: 'maxDurationSec', label: '最长时长（秒）', kind: 'number', min: 5, max: 60 },
    { key: 'showWaveform', label: '显示波形', kind: 'toggle' },
    { key: 'showDuration', label: '显示时长', kind: 'toggle' },
    { key: 'label', label: '小标题', kind: 'text', maxLength: 12 },
    { key: 'allowDisplayPlay', label: '屏端可播放', kind: 'toggle' },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
  'photo-wall': [
    { key: 'albumId', label: '照片来源（本机相册 id）', kind: 'text', maxLength: 32 },
    { key: 'maxPhotos', label: '最多张数', kind: 'number', min: 2, max: 9 },
    {
      key: 'columns',
      label: '列数',
      kind: 'select',
      numeric: true,
      options: [
        { value: '2', label: '2 列' },
        { value: '3', label: '3 列' },
      ],
    },
    {
      key: 'gap',
      label: '间距',
      kind: 'select',
      options: [
        { value: 'none', label: '无' },
        { value: 'sm', label: '小' },
        { value: 'md', label: '中' },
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
      key: 'mode',
      label: '切换',
      kind: 'select',
      options: [
        { value: 'fixed', label: '固定' },
        { value: 'daily', label: '每天换一组' },
      ],
    },
    { key: 'emptyText', label: '空态文案', kind: 'text', maxLength: 24 },
  ],
}

export function Field({
  field,
  value,
  onChange,
}: {
  field: FieldDef
  value: WidgetProps[string] | undefined
  onChange: (value: string | number | boolean) => void
}) {
  const label = <span className="text-xs text-[var(--muted)]">{field.label}</span>
  // 走查 P1-5：输入统一 16px，避免移动端聚焦时被浏览器放大。
  const inputClass =
    'mt-1 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]'

  if (field.kind === 'toggle') {
    return (
      <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--text)]">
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
    const options = field.options ?? []
    const current = String(value ?? '')
    const emit = (next: string) => onChange(field.numeric ? Number(next) : next)

    // 2–5 项用分段控件；更多项用一行当前值 + 底部 sheet，不再用原生 select。
    if (options.length <= 5) {
      return (
        <div>
          {label}
          <div className="mt-1">
            <Segmented label={field.label} value={current} options={options} onChange={emit} />
          </div>
        </div>
      )
    }

    return <ChoiceField field={field} value={current} onChange={emit} />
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
        <span className="mt-1 block text-right text-xs text-[var(--muted)]">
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

/**
 * 选项多于 5 项时不再用原生 select（走查 P1-5）：
 * 一行显示当前值，点开底部 sheet 选，行高 48 便于手指点。
 */
function ChoiceField({
  field,
  value,
  onChange,
}: {
  field: FieldDef
  value: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const options = field.options ?? []
  const current = options.find((option) => option.value === value)

  return (
    <div>
      <span className="text-xs text-[var(--muted)]">{field.label}</span>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mt-1 flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-left text-base text-[var(--text)]"
      >
        <span className="truncate">{current?.label ?? '未选择'}</span>
        <Icon name="chevron" size={16} className="shrink-0 text-[var(--muted)]" />
      </button>
      <Sheet open={open} title={field.label} onClose={() => setOpen(false)}>
        <ul className="divide-y divide-[var(--border)]">
          {options.map((option) => (
            <li key={option.value}>
              <button
                type="button"
                aria-pressed={option.value === value}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
                className="flex min-h-12 w-full items-center justify-between gap-2 px-1 text-left text-base text-[var(--text)]"
              >
                <span className="truncate">{option.label}</span>
                {option.value === value ? (
                  <Icon name="check" size={18} className="shrink-0 text-[var(--accent)]" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  )
}

export function WidgetDataEditor({ block }: { block: BlockInstance }) {
  return <DataEditor block={block} />
}

function DataEditor({ block }: { block: BlockInstance }) {
  if (block.widget === 'album') {
    return <AlbumDataEditor albumId={String(block.props.albumId ?? 'default')} />
  }
  if (block.widget === 'photo-wall') {
    return (
      <PhotoWallDataEditor
        albumId={String(block.props.albumId ?? 'default')}
        maxPhotos={Number(block.props.maxPhotos ?? 4)}
      />
    )
  }
  if (block.widget === 'drawing') {
    return <DrawingDataEditor drawingId={String(block.props.drawingId ?? 'default')} />
  }
  if (block.widget === 'voice-note') {
    return (
      <div className="mt-4 text-xs leading-relaxed text-[var(--muted)]">
        在预览区点“录音”开始，只在用户点击时申请麦克风；音频只存本机，不同步、不导出。
      </div>
    )
  }
  if (block.widget === 'chat-wall') {
    return (
      <div className="mt-4 text-xs leading-relaxed text-[var(--muted)]">
        与信息板共用空间留言；按时间正序展示，private 留言不会进入屏端与导出。
      </div>
    )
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
      <div className="mt-4 text-xs leading-relaxed text-[var(--muted)]">
        计时需在屏端点击开始/暂停；控制端只改配置，不远程启动。
      </div>
    )
  }
  if (block.widget === 'weather') {
    return (
      <div className="mt-4 text-xs leading-relaxed text-[var(--muted)]">
        只使用内置城市表，不读取定位；网络不可用时显示缓存或空态。
      </div>
    )
  }
  if (block.widget === 'daily-quote') {
    return (
      <div className="mt-4 text-xs leading-relaxed text-[var(--muted)]">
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
    <>
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[var(--muted)]">本机照片 · {assets.length} 张</p>
          <label className="min-h-11 cursor-pointer rounded-full bg-[var(--accent)] px-3 text-xs font-medium  text-[var(--bg)]">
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
          <p className="mt-2 text-xs text-[var(--warn)]">存储不可用，照片只在本次会话。</p>
        ) : null}
        {notice ? <p className="mt-1 text-xs text-[var(--muted)]">{notice}</p> : null}
        {status === 'error' ? (
          <p className="mt-2 text-xs text-[var(--danger)]">读取照片失败。</p>
        ) : null}

        <div className="mt-2 grid grid-cols-4 gap-2">
          {assets.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => void removeAlbumAsset(albumId, asset.id)}
              className="relative aspect-square overflow-hidden rounded-xl bg-[var(--surface)]"
              aria-label={`删除 ${asset.name}`}
            >
              {thumbs[asset.id] ? (
                <img src={thumbs[asset.id]} alt="" className="h-full w-full object-cover" />
              ) : null}
            </button>
          ))}
        </div>
        {assets.length === 0 && status === 'ready' ? (
          <p className="mt-2 text-xs text-[var(--muted)]">还没有照片。</p>
        ) : null}
      </div>

      <PhotoSendPanel albumId={albumId} />
    </>
  )
}

function PhotoWallDataEditor({ albumId, maxPhotos }: { albumId: string; maxPhotos: number }) {
  const { assets, status } = useAlbumAssets(albumId)
  const thumbs = useThumbUrls(assets)
  const { selection, toggle } = usePhotoWallSelection(albumId)
  const selected = new Set(selection?.assetIds ?? [])

  return (
    <>
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[var(--muted)]">
            已选 {selected.size} / {maxPhotos} 张 · 只存本机
          </p>
        </div>

        <div className="mt-2 grid grid-cols-4 gap-2">
          {assets.map((asset) => {
            const active = selected.has(asset.id)
            return (
              <button
                key={asset.id}
                type="button"
                aria-pressed={active}
                aria-label={`${active ? '取消' : '选择'} ${asset.name}`}
                onClick={() => void toggle(asset.id, maxPhotos)}
                className={`relative aspect-square overflow-hidden rounded-xl bg-[var(--surface)] ${
                  active ? 'ring-2 ring-[var(--accent)]' : ''
                }`}
              >
                {thumbs[asset.id] ? (
                  <img src={thumbs[asset.id]} alt="" className="h-full w-full object-cover" />
                ) : null}
              </button>
            )
          })}
        </div>

        {assets.length === 0 && status === 'ready' ? (
          <p className="mt-2 text-xs text-[var(--muted)]">相册里还没有照片，先在相册组件导入。</p>
        ) : null}
      </div>

      <PhotoSendPanel albumId={albumId} />
    </>
  )
}

function DrawingDataEditor({ drawingId }: { drawingId: string }) {
  const [busy, setBusy] = useState(false)

  return (
    <div className="mt-4 flex items-center justify-between gap-2">
      <p className="text-xs leading-relaxed text-[var(--muted)]">
        在预览画板上直接画；笔迹整幅同步，单幅 ≤ 24 KB。
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await clearDrawing(drawingId)
          setBusy(false)
        }}
        className="min-h-11 shrink-0 rounded-full border border-[var(--bg)] px-3 text-xs text-[var(--danger)] disabled:opacity-40"
      >
        清空
      </button>
    </div>
  )
}

function TodoDataEditor({ listId }: { listId: string }) {
  const { items, status, add, remove } = useTodos(listId)
  const [draft, setDraft] = useState('')

  return (
    <div className="mt-4">
      <div className="flex gap-2">
        <input
          value={draft}
          maxLength={40}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="添加一条待办"
          className="min-h-11 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          disabled={!draft.trim()}
          onClick={async () => {
            await add(draft)
            setDraft('')
          }}
          className="min-h-11 rounded-full bg-[var(--accent)] px-3 text-xs font-medium text-[var(--bg)] disabled:opacity-40"
        >
          添加
        </button>
      </div>

      {status === 'error' ? (
        <p className="mt-2 text-xs text-[var(--danger)]">读取待办失败。</p>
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
              className="text-xs text-[var(--danger)]"
            >
              删除
            </button>
          </li>
        ))}
      </ul>
      {items.length > 10 ? (
        <p className="mt-1 text-xs text-[var(--muted)]">还有 {items.length - 10} 条…</p>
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
  const invalidRange = startMin !== undefined && endMin !== undefined && endMin <= startMin
  const timeError = oneSided
    ? '开始与结束时间需要同时填写'
    : invalidRange
      ? '结束时间需要晚于开始时间'
      : ''
  const canAdd = title.trim().length > 0 && !timeError

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        <input
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs text-[var(--text)]"
        />
        <input
          value={title}
          maxLength={20}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="事件标题"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
        />
        <input
          type="time"
          value={start}
          onChange={(event) => setStart(event.target.value)}
          aria-label="开始时间（留空为全天）"
          className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs text-[var(--text)]"
        />
        <input
          type="time"
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          aria-label="结束时间（留空为全天）"
          className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs text-[var(--text)]"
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
          className="min-h-11 rounded-full bg-[var(--accent)] px-3 text-xs font-medium text-[var(--bg)] disabled:opacity-40"
        >
          添加
        </button>
      </div>

      {timeError ? <p className="mt-1 text-xs text-[var(--danger)]">{timeError}</p> : null}
      <p className="mt-1 text-xs text-[var(--muted)]">
        日历与日程共用同一份事件；留空时间即为全天。
      </p>

      {status === 'error' ? (
        <p className="mt-2 text-xs text-[var(--danger)]">读取日历失败。</p>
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
              className="shrink-0 text-xs text-[var(--danger)]"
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
  // 深链直接进数据页时用户可能先输入：加载回来不能把刚敲的字覆盖掉。
  const touched = useRef(false)

  useEffect(() => {
    if (status !== 'ready' || loaded) return
    if (!touched.current) {
      setDraft(text)
      latest.current = { draft: text, title }
    }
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
    <div className="mt-4">
      <textarea
        value={draft}
        maxLength={20_000}
        rows={6}
        onChange={(event) => {
          touched.current = true
          setDraft(event.target.value)
        }}
        placeholder="在这里写下正文；只保存在本机"
        className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-2 text-sm leading-relaxed text-[var(--text)] outline-none focus:border-[var(--accent)]"
      />
      <div className="mt-1 flex justify-between text-xs text-[var(--muted)]">
        <span>{draft.length}/20000 字</span>
        <span>{notebookIndicator(0, pages.length) || '空白'}</span>
      </div>
      {status === 'error' ? (
        <p className="mt-1 text-xs text-[var(--danger)]">读取记事本失败。</p>
      ) : null}
    </div>
  )
}

/** 数据页标题：按组件类型给一个可读名字（P7）。 */
export const DATA_PAGE_TITLE: Record<string, string> = {
  todo: '待办清单',
  calendar: '日历事件',
  agenda: '日程',
  album: '相册照片',
  'photo-wall': '照片墙',
  notebook: '记事本正文',
  drawing: '画板',
  'voice-note': '语音',
  timer: '计时状态',
  weather: '天气设置',
  'daily-quote': '每日一句',
  'chat-wall': '聊天墙',
  board: '信息板',
  note: '便签',
  list: '清单',
  metric: '数字',
  clock: '时钟',
  presence: '在场',
  qr: '二维码',
}

const WIDGETS_WITH_DATA = new Set([
  'todo',
  'calendar',
  'agenda',
  'album',
  'photo-wall',
  'notebook',
  'drawing',
  'voice-note',
  'chat-wall',
  'timer',
  'weather',
  'daily-quote',
])

export function hasDataEditor(widget: string): boolean {
  return WIDGETS_WITH_DATA.has(widget)
}

/** private/local 内容只存本机：数据页要明确写出来，避免被当成云端同步。 */
export const PRIVATE_WIDGETS = new Set(['album', 'photo-wall', 'notebook', 'drawing', 'voice-note'])
