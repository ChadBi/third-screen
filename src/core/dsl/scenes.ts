import type { CompileResult } from './compile'
import { compileDsl } from './compile'
import type { DslDraft } from './schema'

/**
 * M1 的 6 个场景模板。
 * 模板只是一份 DSL 草稿，必须与 AI 输出走同一条 compileDsl + validateDoc 路径；
 * 模板不预置照片、待办、日历事件或记事本正文，避免把示例数据当成用户数据。
 */
export type SceneTemplateId =
  | 'clock-station'
  | 'photo-wall'
  | 'family-board'
  | 'todo-list'
  | 'monthly-calendar'
  | 'notebook'

export interface SceneTemplate {
  id: SceneTemplateId
  name: string
  description: string
  /** 一句话示例，可直接填进 AI 输入框继续修改。 */
  example: string
  /** 主要组件，用于回归集与 UI 提示。 */
  primaryWidget: string
  draft: DslDraft
}

export const SCENE_TEMPLATES: SceneTemplate[] = [
  {
    id: 'clock-station',
    name: '时钟站',
    description: '大时钟 + 日期星期，适合玄关、书桌或床头',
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
    id: 'photo-wall',
    name: '相框墙',
    description: '本机相册轮播，没有照片时显示空态',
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
    id: 'family-board',
    name: '家庭信息板',
    description: '留言 + 谁在 + 时间，适合玄关',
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
    id: 'todo-list',
    name: '待办清单',
    description: '今日待办与勾选，不预置假任务',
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
    id: 'monthly-calendar',
    name: '月历',
    description: '本月日历与今天高亮，不预置日程',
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
    id: 'notebook',
    name: '记事本',
    description: '一页慢读文字，正文只由用户输入',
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
export function buildSceneDoc(
  id: string,
  options: { now?: number } = {},
): CompileResult {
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
