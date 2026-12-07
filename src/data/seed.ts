import type { ScreenSpec, Space, SpaceEvent } from '../core/model'

export const DEFAULT_SPACE_ID = 'dorm-301'
export const ME_ID = 'm1'

export function createSeedSpace(now = Date.now()): Space {
  return {
    id: DEFAULT_SPACE_ID,
    name: '301 宿舍',
    type: 'dorm',
    members: [
      {
        id: ME_ID,
        name: '我',
        role: 'owner',
        presence: 'here',
        sharePresence: true,
        fairnessCredit: 0,
      },
      {
        id: 'm2',
        name: '阿哲',
        role: 'member',
        presence: 'away',
        eta: now + 90 * 60_000,
        sharePresence: true,
        fairnessCredit: 6,
      },
      {
        id: 'm3',
        name: '小北',
        role: 'member',
        presence: 'here',
        sharePresence: true,
        fairnessCredit: 10,
      },
      {
        id: 'm4',
        name: '老何',
        role: 'member',
        presence: 'sleeping',
        sharePresence: true,
        fairnessCredit: 14,
      },
    ],
    screens: [{ id: 'screen-1', name: '门口旧手机', orientation: 'portrait' }],
    rules: {
      quietStart: '23:00',
      quietEnd: '07:00',
      mainHoldMs: 60_000,
      tickerIntervalMs: 20_000,
    },
    theme: {
      mode: 'dorm-night',
      accent: '#7DD3FC',
      fontScale: 1,
      density: 'normal',
    },
    createdAt: now,
  }
}

export function createSeedSpec(space: Space = createSeedSpace()): ScreenSpec {
  return {
    version: '1.0',
    meta: {
      title: space.name,
      tone: 'calm',
      refresh: 60,
    },
    theme: { ...space.theme },
    slots: {
      header: [
        {
          id: 'w-clock',
          type: 'clock',
          slot: 'header',
          props: { format: 'HH:mm' },
          visibility: 'space',
        },
      ],
      main: [
        {
          id: 'w-presence',
          type: 'presence',
          slot: 'main',
          props: { show: 'list' },
          visibility: 'space',
        },
      ],
      ticker: [
        {
          id: 'w-ticker',
          type: 'note',
          slot: 'ticker',
          props: { text: '说一句话，让这块屏变个样子' },
          visibility: 'space',
        },
      ],
      footer: [
        {
          id: 'w-footer',
          type: 'note',
          slot: 'footer',
          props: { text: '第三块屏 · 301' },
          visibility: 'space',
        },
      ],
    },
  }
}

export function createSeedEvents(now = Date.now()): SpaceEvent[] {
  return [
    {
      id: 'e-welcome',
      type: 'message',
      authorId: 'm3',
      createdAt: now - 5 * 60_000,
      priority: 'normal',
      visibility: 'space',
      payload: { text: '今天谁最后一个走？记得关窗。' },
    },
  ]
}
