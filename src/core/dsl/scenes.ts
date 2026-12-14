import type { CompileResult } from './compile'
import { compileDsl } from './compile'
import type { DslDraft } from './schema'

/**
 * 场景模板：6 个 M1 模板 + 4 个 M2 用途模板。
 * 模板只是一份 DSL 草稿，必须与 AI 输出走同一条 compileDsl + validateDoc 路径；
 * 模板不预置照片、聊天内容、待办、日历事件或记事本正文，避免把示例数据当成用户数据。
 */
export type SceneTemplateId =
  | 'clock-station'
  | 'monthly-calendar'
  | 'family-board'
  | 'chat-wall'
  | 'todo-list'
  | 'focus-timer'
  | 'album-wall'
  | 'photo-wall'
  | 'drawing'
  | 'notebook'

export type SceneTemplateGroup = 'time' | 'people' | 'focus' | 'create'

export type SceneTemplateIcon =
  | 'clock'
  | 'calendar'
  | 'board'
  | 'chat'
  | 'checklist'
  | 'timer'
  | 'frame'
  | 'grid'
  | 'pencil'
  | 'note'

export interface SceneTemplate {
  id: SceneTemplateId
  name: string
  description: string
  /** 控制端模板库的用途分组。 */
  group: SceneTemplateGroup
  icon: SceneTemplateIcon
  /** 一句话示例，可直接填进 AI 输入框继续修改。 */
  example: string
  /** 主要组件，用于回归集与 UI 提示。 */
  primaryWidget: string
  draft: DslDraft
}

export const SCENE_TEMPLATE_GROUPS: Array<{ id: SceneTemplateGroup; name: string }> = [
  { id: 'time', name: '时间与日程' },
  { id: 'people', name: '家人与留言' },
  { id: 'focus', name: '待办与专注' },
  { id: 'create', name: '照片与创作' },
]

export const SCENE_TEMPLATES: SceneTemplate[] = [
  {
    id: 'clock-station',
    name: '时钟站',
    description: '大时钟 + 日期星期，适合玄关、书桌或床头',
    group: 'time',
    icon: 'clock',
    example: '把这块屏做成大时钟，显示日期和星期',
    primaryWidget: 'clock',
    draft: {
      title: '时钟站',
      theme: { id: 'midnight' },
      density: 'comfortable',
      blocks: [
        {
          key: 'clock',
          widget: 'clock',
          role: 'main',
          size: 'hero',
          props: { format: 'HH:mm', showDate: true, showWeekday: true, emphasize: 'time' },
        },
        { key: 'hint', widget: 'note', role: 'footer', props: { text: '时间在这里，慢慢来' } },
      ],
    },
  },
  {
    id: 'monthly-calendar',
    name: '月历',
    description: '本月日历与今天高亮，不预置日程',
    group: 'time',
    icon: 'calendar',
    example: '显示这个月的日历，今天高亮',
    primaryWidget: 'calendar',
    draft: {
      title: '月历',
      theme: { id: 'paper' },
      density: 'comfortable',
      blocks: [
        {
          key: 'calendar',
          widget: 'calendar',
          role: 'main',
          size: 'hero',
          props: {
            source: 'events',
            firstDayOfWeek: 1,
            highlightToday: true,
            showEventDots: true,
          },
        },
        { key: 'clock', widget: 'clock', role: 'footer', props: { format: 'HH:mm' } },
      ],
    },
  },
  {
    id: 'family-board',
    name: '家庭信息板',
    description: '留言 + 谁在 + 时间，适合玄关',
    group: 'people',
    icon: 'board',
    example: '玄关放一块家庭信息板，写一句欢迎回家',
    primaryWidget: 'board',
    draft: {
      title: '家庭信息板',
      theme: { id: 'home-warm' },
      density: 'comfortable',
      blocks: [
        {
          key: 'clock',
          widget: 'clock',
          role: 'header',
          size: 'sm',
          props: { format: 'HH:mm', showDate: true },
        },
        {
          key: 'board',
          widget: 'board',
          role: 'main',
          size: 'lg',
          props: { source: 'static', title: '家里', text: '欢迎回家，今天也辛苦了' },
        },
        { key: 'presence', widget: 'presence', role: 'footer', props: { show: 'count' } },
      ],
    },
  },
  {
    id: 'chat-wall',
    name: '聊天墙',
    description: '最近的留言按时间排开，底部一句安静的话',
    group: 'people',
    icon: 'chat',
    example: '宿舍放一面聊天墙，底部来一句晚安',
    primaryWidget: 'chat-wall',
    draft: {
      title: '聊天墙',
      theme: { id: 'dorm-night' },
      density: 'comfortable',
      blocks: [
        {
          key: 'chat',
          widget: 'chat-wall',
          role: 'main',
          size: 'hero',
          props: {
            maxMessages: 12,
            filter: 'today',
            showAvatar: true,
            showTime: true,
            groupByDay: false,
            autoScroll: true,
            emptyText: '还没有人说话',
          },
        },
        {
          key: 'quote',
          widget: 'daily-quote',
          role: 'footer',
          size: 'sm',
          props: {
            libraryId: 'default',
            mode: 'daily',
            text: '',
            showAuthor: true,
            showDate: false,
            emptyText: '今天还没有句子',
          },
        },
      ],
    },
  },
  {
    id: 'todo-list',
    name: '待办清单',
    description: '今日待办与勾选，不预置假任务',
    group: 'focus',
    icon: 'checklist',
    example: '把今天要做的事放上去，做成待办清单',
    primaryWidget: 'todo',
    draft: {
      title: '待办清单',
      theme: { id: 'desk-cool' },
      density: 'comfortable',
      blocks: [
        {
          key: 'clock',
          widget: 'clock',
          role: 'header',
          size: 'sm',
          props: { format: 'HH:mm' },
        },
        {
          key: 'todo',
          widget: 'todo',
          role: 'main',
          size: 'hero',
          props: {
            listId: 'default',
            view: 'today',
            showCount: true,
            emptyText: '今天还没有安排',
          },
        },
        {
          key: 'hint',
          widget: 'board',
          role: 'ticker',
          props: { source: 'static', text: '一次只做一件事' },
        },
      ],
    },
  },
  {
    id: 'focus-timer',
    name: '专注计时',
    description: '番茄钟配今日待办，适合书桌',
    group: 'focus',
    icon: 'timer',
    example: '书桌放一个番茄钟和今日待办',
    primaryWidget: 'timer',
    draft: {
      title: '专注计时',
      theme: { id: 'desk-cool' },
      density: 'comfortable',
      blocks: [
        {
          key: 'timer',
          widget: 'timer',
          role: 'main',
          size: 'hero',
          props: {
            mode: 'pomodoro',
            durationSec: 1500,
            focusSec: 1500,
            breakSec: 300,
            longBreakSec: 900,
            rounds: 4,
            autoNext: false,
            showProgress: true,
            label: '专注',
            idleText: '点一下开始',
          },
        },
        {
          key: 'todo',
          widget: 'todo',
          role: 'aside',
          size: 'lg',
          props: {
            listId: 'default',
            view: 'today',
            groupBy: 'none',
            showDone: false,
            showCount: true,
            maxVisible: 8,
            allowCheck: true,
            sort: 'manual',
            showDue: false,
            emptyText: '今天还没有安排',
          },
        },
      ],
    },
  },
  {
    id: 'album-wall',
    name: '相框墙',
    description: '本机相册轮播，没有照片时显示空态',
    group: 'create',
    icon: 'frame',
    example: '把这块屏做成相框墙，轮播我们的照片',
    primaryWidget: 'album',
    draft: {
      title: '相框墙',
      theme: { id: 'paper' },
      density: 'comfortable',
      blocks: [
        {
          key: 'album',
          widget: 'album',
          role: 'main',
          size: 'hero',
          props: {
            albumId: 'default',
            mode: 'carousel',
            intervalSec: 10,
            fit: 'cover',
            showCaption: true,
            emptyText: '还没有照片',
          },
        },
        { key: 'clock', widget: 'clock', role: 'footer', props: { format: 'HH:mm' } },
      ],
    },
  },
  {
    id: 'photo-wall',
    name: '照片墙',
    description: '多张照片拼一面墙，角落留时间',
    group: 'create',
    icon: 'grid',
    example: '客厅放一面照片墙，角落留个时间',
    primaryWidget: 'photo-wall',
    draft: {
      title: '照片墙',
      theme: { id: 'home-warm' },
      density: 'comfortable',
      blocks: [
        {
          key: 'clock',
          widget: 'clock',
          role: 'header',
          size: 'sm',
          props: { format: 'HH:mm' },
        },
        {
          key: 'wall',
          widget: 'photo-wall',
          role: 'main',
          size: 'hero',
          props: {
            albumId: 'default',
            maxPhotos: 4,
            columns: 2,
            gap: 'sm',
            fit: 'cover',
            showCaption: false,
            mode: 'fixed',
            emptyText: '还没有照片',
          },
        },
      ],
    },
  },
  {
    id: 'drawing',
    name: '画板',
    description: '整屏留白，随手涂鸦或写一句',
    group: 'create',
    icon: 'pencil',
    example: '给孩子一块整屏画板，下面留一行提示',
    primaryWidget: 'drawing',
    draft: {
      title: '画板',
      theme: { id: 'paper' },
      density: 'spacious',
      blocks: [
        {
          key: 'canvas',
          widget: 'drawing',
          role: 'main',
          size: 'hero',
          props: {
            drawingId: 'default',
            strokeWidth: 4,
            color: 'accent',
            background: 'surface',
            allowClearOnDisplay: false,
            emptyText: '在控制端画点什么',
          },
        },
        {
          key: 'hint',
          widget: 'note',
          role: 'footer',
          props: { text: '在控制端画，屏上同步' },
        },
      ],
    },
  },
  {
    id: 'notebook',
    name: '记事本',
    description: '一页慢读文字，正文只由用户输入',
    group: 'create',
    icon: 'note',
    example: '放一个记事本，让我自己写内容',
    primaryWidget: 'notebook',
    draft: {
      title: '记事本',
      theme: { id: 'paper' },
      density: 'comfortable',
      blocks: [
        {
          key: 'clock',
          widget: 'clock',
          role: 'header',
          size: 'sm',
          props: { format: 'HH:mm', showDate: true },
        },
        {
          key: 'notebook',
          widget: 'notebook',
          role: 'main',
          size: 'hero',
          props: {
            notebookId: 'default',
            mode: 'page',
            title: '记事本',
            emptyText: '还没有内容',
          },
        },
      ],
    },
  },
]

export function sceneById(id: string): SceneTemplate | null {
  return SCENE_TEMPLATES.find((template) => template.id === id) ?? null
}

/**
 * 模板编译入口：与 AI 共用确定性编译器与六层校验。
 * 失败时不返回半成品，调用方保留当前文档。
 */
export function buildSceneDoc(id: string, options: { now?: number } = {}): CompileResult {
  const template = sceneById(id)
  if (!template) {
    return {
      ok: false,
      issues: [{ layer: 'structure', path: ['scene'], message: `未知场景模板 ${id}` }],
    }
  }

  return compileDsl(template.draft, {
    now: options.now ?? Date.now(),
    id: `scr_scene_${template.id}`,
    origin: 'manual',
    source: 'preset',
  })
}
