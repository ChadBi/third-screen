import type { ScreenSpec, Slot, Space, SpaceType, ThemeTokens, Widget, WidgetPropValue, WidgetType } from './model'

/**
 * 3 个首发模板。模板只决定慢层（主题 + 四槽排布），
 * 成员、规则、事件属于空间本身，切换模板不得动它们。
 */
export type TemplateId = 'dorm' | 'home' | 'desk'

export interface TemplateInfo {
  id: TemplateId
  name: string
  description: string
  spaceType: SpaceType
  theme: ThemeTokens
}

export const TEMPLATES: TemplateInfo[] = [
  {
    id: 'dorm',
    name: '宿舍 / 合租',
    description: '谁在、谁晚归、今晚的提醒',
    spaceType: 'dorm',
    theme: { mode: 'dorm-night', accent: '#7DD3FC', fontScale: 1, density: 'normal' },
  },
  {
    id: 'home',
    name: '家庭玄关',
    description: '到家、出门、留一句话',
    spaceType: 'home',
    theme: { mode: 'home-warm', accent: '#A34A08', fontScale: 1, density: 'normal' },
  },
  {
    id: 'desk',
    name: '共享工位',
    description: '今天的重点与专注',
    spaceType: 'desk',
    theme: { mode: 'desk-cool', accent: '#A3E635', fontScale: 1, density: 'normal' },
  },
]

export function templateById(id: TemplateId): TemplateInfo {
  return TEMPLATES.find((item) => item.id === id) ?? TEMPLATES[0]
}

/** 空间类型映射到最接近的模板；shop / class 复用 desk 的信息密度。 */
export function templateForSpaceType(type: SpaceType): TemplateInfo {
  if (type === 'home' || type === 'shop') return templateById('home')
  if (type === 'desk' || type === 'class') return templateById('desk')
  return templateById('dorm')
}

function widget(
  type: WidgetType,
  slot: Slot,
  props: Record<string, WidgetPropValue>,
): Widget {
  return {
    id: `w-tpl-${slot}-${type}`,
    type,
    slot,
    props,
    visibility: 'space',
  }
}

function clock(slot: Slot = 'header'): Widget {
  return widget('clock', slot, { format: 'HH:mm' })
}

function presence(slot: Slot = 'main', show: 'list' | 'count' = 'list'): Widget {
  return widget('presence', slot, { show })
}

function note(slot: Slot, text: string): Widget {
  return widget('note', slot, { text })
}

function specFor(
  space: Space,
  theme: ThemeTokens,
  slots: ScreenSpec['slots'],
): ScreenSpec {
  return {
    version: '1.0',
    meta: {
      title: space.name,
      tone: theme.mode === 'home-warm' ? 'warm' : 'calm',
      refresh: 60,
    },
    theme,
    slots,
  }
}

function dormSpec(space: Space): ScreenSpec {
  return specFor(space, { ...templateById('dorm').theme }, {
    header: [clock()],
    main: [presence('main', 'list')],
    ticker: [note('ticker', '今晚谁最后一个走？记得关窗')],
    footer: [note('footer', '今天也要好好吃饭')],
  })
}

function homeSpec(space: Space): ScreenSpec {
  return specFor(space, { ...templateById('home').theme }, {
    header: [clock()],
    main: [note('main', '欢迎回家'), presence('main', 'count')],
    ticker: [note('ticker', '出门记得带钥匙')],
    footer: [note('footer', '灯为你留着')],
  })
}

function deskSpec(space: Space): ScreenSpec {
  return specFor(space, { ...templateById('desk').theme }, {
    header: [clock()],
    main: [
      widget('metric', 'main', { label: '今日专注', value: '0', unit: '分钟' }),
      widget('list', 'main', {
        title: '今日三件事',
        items: '先做最重要的一件事\n再把碎片时间收好\n最后留十分钟复盘',
      }),
    ],
    ticker: [note('ticker', '先做最重要的一件事')],
    footer: [presence('footer', 'count')],
  })
}

export function buildTemplateSpec(id: TemplateId, space: Space): ScreenSpec {
  if (id === 'home') return homeSpec(space)
  if (id === 'desk') return deskSpec(space)
  return dormSpec(space)
}
