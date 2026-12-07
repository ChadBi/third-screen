import type { ScreenSpec, Space, Widget } from './model'
import { buildTemplateSpec, templateForSpaceType } from './templates'

/**
 * 首次打开 / 离线 / 无上下文时的"今天"。
 * 硬规则：必须给出理由（来自时间、星期或节日），不随机生成废话。
 */
export interface TodayResult {
  spec: ScreenSpec
  reason: string
}

interface Festival {
  name: string
  month: number
  day: number
}

const FESTIVALS: Festival[] = [
  { name: '元旦', month: 1, day: 1 },
  { name: '情人节', month: 2, day: 14 },
  { name: '劳动节', month: 5, day: 1 },
  { name: '儿童节', month: 6, day: 1 },
  { name: '国庆', month: 10, day: 1 },
  { name: '圣诞', month: 12, day: 25 },
]

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const FESTIVAL_HORIZON_DAYS = 45

function startOfDay(time: number): number {
  const date = new Date(time)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

const DAY_MS = 24 * 60 * 60_000

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function nextFestival(now: number): { name: string; days: number; date: string } | null {
  const today = startOfDay(now)
  const currentYear = new Date(today).getFullYear()

  let best: { name: string; at: number } | null = null

  for (const festival of FESTIVALS) {
    for (const year of [currentYear, currentYear + 1]) {
      const at = new Date(year, festival.month - 1, festival.day).getTime()
      if (at < today) continue
      if (!best || at < best.at) best = { name: festival.name, at }
    }
  }

  if (!best) return null

  const days = Math.round((best.at - today) / DAY_MS)
  if (days > FESTIVAL_HORIZON_DAYS) return null

  const date = new Date(best.at)
  return {
    name: best.name,
    days,
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
  }
}

function greeting(now: number): { text: string; reason: string } {
  const hour = new Date(now).getHours()

  if (hour >= 5 && hour < 11) {
    return { text: '早上好，今天也要好好吃饭', reason: '早上的第一件事，先看一眼今天' }
  }
  if (hour >= 11 && hour < 14) {
    return { text: '中午了，记得先吃饭', reason: '中午了，别把自己忙过去' }
  }
  if (hour >= 14 && hour < 18) {
    return { text: '下午好，把要紧的事先做掉', reason: '下午适合处理最要紧的那件事' }
  }
  if (hour >= 18 && hour < 23) {
    return { text: '晚上好，今天辛苦了', reason: '晚上好，空间里有人回来了' }
  }
  return { text: '夜深了，早点休息', reason: '夜深了，把音量调低一点' }
}

function weekdayReason(now: number): { text: string; reason: string } {
  const day = new Date(now).getDay()

  if (day === 0) return { text: '周末了，慢一点也没关系', reason: '周日，给自己留一点空白' }
  if (day === 6) return { text: '周末了，今天可以晚一点', reason: '周六，今天不用赶时间' }
  if (day === 5) return { text: '周五了，快解放了', reason: '周五，收个尾就好' }

  const distance = 5 - day
  return {
    text: `${WEEKDAYS[day]}，离周末还有 ${distance} 天`,
    reason: `${WEEKDAYS[day]}，先过好今天`,
  }
}

function primaryWidget(now: number): { widget: Widget; reason: string } {
  const festival = nextFestival(now)

  if (festival) {
    if (festival.days === 0) {
      return {
        widget: {
          id: 'w-today-main-primary',
          type: 'note',
          slot: 'main',
          props: { text: `今天是${festival.name}，好好过` },
          visibility: 'space',
        },
        reason: `今天是${festival.name}`,
      }
    }

    return {
      widget: {
        id: 'w-today-main-primary',
        type: 'countdown',
        slot: 'main',
        props: { label: `距离${festival.name}`, target: festival.date },
        visibility: 'space',
      },
      reason: `距离${festival.name}还有 ${festival.days} 天`,
    }
  }

  const day = new Date(now).getDay()
  const weekend = day === 0 || day === 6
  const picked = weekend ? weekdayReason(now) : greeting(now)

  return {
    widget: {
      id: 'w-today-main-primary',
      type: 'note',
      slot: 'main',
      props: { text: picked.text },
      visibility: 'space',
    },
    reason: weekend ? weekdayReason(now).reason : picked.reason,
  }
}

export function buildTodaySpec(space: Space, now = Date.now()): TodayResult {
  const template = templateForSpaceType(space.type)
  const base = buildTemplateSpec(template.id, space)
  const primary = primaryWidget(now)

  const main: Widget[] = [
    primary.widget,
    {
      id: 'w-today-main-presence',
      type: 'presence',
      slot: 'main',
      props: { show: template.id === 'dorm' ? 'list' : 'count' },
      visibility: 'space',
    },
  ]

  const ticker: Widget = {
    id: 'w-today-ticker',
    type: 'note',
    slot: 'ticker',
    props: { text: primary.reason.slice(0, 24) },
    visibility: 'space',
  }

  return {
    reason: primary.reason,
    spec: {
      ...base,
      meta: { ...base.meta, title: '今天', refresh: 60 },
      slots: {
        ...base.slots,
        main,
        ticker: [ticker],
      },
    },
  }
}
