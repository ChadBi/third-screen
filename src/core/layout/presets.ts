import type {
  BlockInstance,
  Density,
  LayoutNode,
  ScreenDoc,
  SizeClass,
  WidgetProps,
} from '../spec/types'
import { manifestById } from '../widgets/manifests'

export type LayoutPresetId = 'classic' | 'board' | 'split' | 'focus' | 'feed'

export interface LayoutPreset {
  id: LayoutPresetId
  title: string
  description: string
  layout: LayoutNode
  blocks: BlockInstance[]
}

export interface PresetOptions {
  now?: number
  themeId?: string
  density?: Density
}

function block(
  id: string,
  widget: string,
  props: WidgetProps,
  size?: SizeClass,
): BlockInstance {
  const manifest = manifestById(widget)
  if (!manifest) throw new Error(`预设引用了未注册组件 ${widget}`)

  return {
    id,
    widget,
    widgetVersion: manifest.version,
    props,
    visibility: 'space',
    ...(size ? { size } : {}),
  }
}

function preset(id: LayoutPresetId, title: string, description: string, layout: LayoutNode): LayoutPreset {
  return { id, title, description, layout, blocks: [] }
}

/** 四槽模板降级为 classic 预设，不再是全局模型。 */
const classicBase = preset(
  'classic',
  '门牌 / 信息板',
  '上中下四段，兼容 v1 的门牌观感',
  {
    type: 'stack',
    direction: 'column',
    gap: 'md',
    padding: 'lg',
    children: [
      {
        type: 'region',
        role: 'header',
        children: [
          {
            type: 'stack',
            direction: 'row',
            gap: 'md',
            align: 'center',
            children: [{ type: 'block', ref: 'b-clock', size: 'md' }],
          },
        ],
      },
      {
        type: 'region',
        role: 'main',
        children: [
          {
            type: 'stack',
            direction: 'column',
            gap: 'md',
            children: [
              { type: 'block', ref: 'b-presence' },
              { type: 'block', ref: 'b-note', size: 'lg' },
            ],
          },
        ],
      },
      {
        type: 'region',
        role: 'ticker',
        children: [
          {
            type: 'stack',
            direction: 'row',
            justify: 'center',
            responsive: { lowTier: { static: true } },
            children: [{ type: 'block', ref: 'b-ticker' }],
          },
        ],
      },
      {
        type: 'region',
        role: 'footer',
        children: [
          {
            type: 'stack',
            direction: 'row',
            justify: 'end',
            children: [{ type: 'block', ref: 'b-footer' }],
          },
        ],
      },
    ],
  },
)

const boardBase = preset('board', '网格看板', '2×2 网格，适合待办、日程与仪表', {
  type: 'region',
  role: 'main',
  children: [
    {
      type: 'grid',
      columns: 2,
      gap: 'md',
      responsive: { sm: { columns: 1 }, lowTier: { columns: 1 } },
      children: [
        { type: 'block', ref: 'b-clock', size: 'md' },
        { type: 'block', ref: 'b-metric' },
        { type: 'block', ref: 'b-list' },
        { type: 'block', ref: 'b-qr' },
      ],
    },
  ],
})

const splitBase = preset('split', '主区 + 侧栏', '左边是重点，右边是时间与在场', {
  type: 'stack',
  direction: 'row',
  gap: 'lg',
  padding: 'lg',
  responsive: {
    sm: { gap: 'md' },
    lowTier: { hide: ['b-presence'] },
  },
  children: [
    {
      type: 'region',
      role: 'main',
      children: [
        {
          type: 'stack',
          direction: 'column',
          gap: 'md',
          children: [{ type: 'block', ref: 'b-note', size: 'lg' }, { type: 'block', ref: 'b-list' }],
        },
      ],
    },
    {
      type: 'region',
      role: 'aside',
      children: [
        {
          type: 'stack',
          direction: 'column',
          gap: 'md',
          justify: 'between',
          children: [
            { type: 'block', ref: 'b-clock', size: 'md' },
            { type: 'block', ref: 'b-presence' },
          ],
        },
      ],
    },
  ],
})

const focusBase = preset('focus', '专注 / 倒计时', '只留一个主角，适合番茄钟与纪念日', {
  type: 'region',
  role: 'main',
  children: [
    {
      type: 'stack',
      direction: 'column',
      gap: 'lg',
      padding: 'xl',
      align: 'center',
      justify: 'center',
      children: [
        { type: 'block', ref: 'b-countdown', size: 'hero' },
        { type: 'block', ref: 'b-note', size: 'md' },
      ],
    },
  ],
})

const feedBase = preset('feed', '留言 / 公告', '主区放内容，底部滚动一条提示', {
  type: 'stack',
  direction: 'column',
  gap: 'md',
  padding: 'lg',
  children: [
    {
      type: 'region',
      role: 'main',
      children: [
        {
          type: 'stack',
          direction: 'column',
          gap: 'md',
          children: [{ type: 'block', ref: 'b-note', size: 'lg' }, { type: 'block', ref: 'b-list' }],
        },
      ],
    },
    {
      type: 'region',
      role: 'ticker',
      children: [
        {
          type: 'stack',
          direction: 'row',
          justify: 'center',
          responsive: { lowTier: { static: true } },
          children: [{ type: 'block', ref: 'b-ticker' }],
        },
      ],
    },
  ],
})

const PRESET_BLOCKS: Record<LayoutPresetId, BlockInstance[]> = {
  classic: [
    block('b-clock', 'clock', { format: 'HH:mm' }, 'md'),
    block('b-presence', 'presence', { show: 'list' }),
    block('b-note', 'note', { text: '今晚谁最后一个走？记得关窗' }, 'lg'),
    block('b-ticker', 'note', { text: '出门记得带钥匙' }),
    block('b-footer', 'note', { text: '今天也要好好吃饭' }),
  ],
  board: [
    block('b-clock', 'clock', { format: 'HH:mm' }, 'md'),
    block('b-metric', 'metric', { label: '今日专注', value: '0', unit: '分钟' }),
    block(
      'b-list',
      'list',
      {
        title: '今日三件事',
        items: '先做最重要的一件事\n再把碎片时间收好\n最后留十分钟复盘',
      },
      'md',
    ),
    block('b-qr', 'qr', { value: 'https://example.com/menu', caption: '扫码点单' }, 'md'),
  ],
  split: [
    block('b-note', 'note', { text: '欢迎回家' }, 'lg'),
    block('b-list', 'list', { title: '今晚', items: '19:30 吃饭\n21:00 复盘' }),
    block('b-clock', 'clock', { format: 'HH:mm' }, 'md'),
    block('b-presence', 'presence', { show: 'count' }),
  ],
  focus: [
    block('b-countdown', 'countdown', { label: '专注', target: '2026-12-31', style: 'big' }, 'hero'),
    block('b-note', 'note', { text: '先做最重要的一件事' }, 'md'),
  ],
  feed: [
    block('b-note', 'note', { text: '欢迎回来，今天的留言会出现在这里' }, 'lg'),
    block('b-list', 'list', { title: '置顶', items: '值日：周一 小北\n垃圾：周二 我' }),
    block('b-ticker', 'note', { text: '有 3 条新留言' }),
  ],
}

export const LAYOUT_PRESETS: LayoutPreset[] = [
  { ...classicBase, blocks: PRESET_BLOCKS.classic },
  { ...boardBase, blocks: PRESET_BLOCKS.board },
  { ...splitBase, blocks: PRESET_BLOCKS.split },
  { ...focusBase, blocks: PRESET_BLOCKS.focus },
  { ...feedBase, blocks: PRESET_BLOCKS.feed },
]

export function presetById(id: string): LayoutPreset {
  return LAYOUT_PRESETS.find((item) => item.id === id) ?? LAYOUT_PRESETS[0]
}

/** 预设是一份合法 DSL 文档，不是函数式模板。 */
export function buildPresetDoc(id: string, options: PresetOptions = {}): ScreenDoc {
  const presetDef = presetById(id)
  const now = options.now ?? Date.now()

  return {
    version: '2.0',
    id: `scr_${presetDef.id}`,
    title: presetDef.title,
    theme: { id: options.themeId ?? 'dorm-night' },
    density: options.density ?? 'comfortable',
    fontScale: 1,
    layout: JSON.parse(JSON.stringify(presetDef.layout)) as LayoutNode,
    blocks: presetDef.blocks.map((item) => ({ ...item, props: { ...item.props } })),
    meta: { source: 'preset', createdAt: now, updatedAt: now },
  }
}
