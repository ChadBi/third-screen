import type { ScreenSpec } from '../core/model'

/**
 * 仅在非生产环境显式打开 AI_MOCK 时使用。
 * E2E 依赖固定文案与 INVALID 触发的非法输出。
 */
export function mockCompileRaw(prompt: string): string {
  if (/invalid/i.test(prompt)) return '这不是 JSON，也没有花括号'

  const spec: ScreenSpec = {
    version: '1.0',
    meta: { title: 'AI 生成的屏', tone: 'calm', refresh: 60 },
    theme: {
      mode: 'dorm-night',
      accent: '#7DD3FC',
      fontScale: 1,
      density: 'normal',
    },
    slots: {
      header: [
        {
          id: 'w-ai-header-0',
          type: 'clock',
          slot: 'header',
          props: { format: 'HH:mm' },
          visibility: 'space',
        },
      ],
      main: [
        {
          id: 'w-ai-main-0',
          type: 'note',
          slot: 'main',
          props: { text: '今晚早点睡，明天再说' },
          visibility: 'space',
        },
      ],
      ticker: [
        {
          id: 'w-ai-ticker-0',
          type: 'note',
          slot: 'ticker',
          props: { text: 'AI 造屏已生效' },
          visibility: 'space',
        },
      ],
      footer: [
        {
          id: 'w-ai-footer-0',
          type: 'note',
          slot: 'footer',
          props: { text: '第三块屏 · AI' },
          visibility: 'space',
        },
      ],
    },
  }

  return JSON.stringify(spec)
}
