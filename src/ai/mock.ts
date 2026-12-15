import type { PatchOp } from '../core/dsl/patch'
import type { DslBlockDraft, DslDraft } from '../core/dsl/schema'
import type { ScreenDoc, WidgetProps } from '../core/spec/types'

/**
 * 仅在非生产环境显式打开 AI_MOCK 时使用。
 * 输出与真实模型相同的 DSL v2 草稿 / patch；E2E 与 prompt 回归共用。
 */

type WidgetDraft = DslBlockDraft

function themeFor(prompt: string): string {
  if (/深夜|暗|别太亮|黑/.test(prompt)) return 'midnight'
  if (/暖|家|玄关|欢迎回家/.test(prompt)) return 'home-warm'
  if (/工位|专注|考试|自习/.test(prompt)) return 'desk-cool'
  if (/纸|记事本|日历|相册|照片/.test(prompt)) return 'paper'
  return 'dorm-night'
}

function block(
  key: string,
  widget: string,
  role: WidgetDraft['role'],
  props: WidgetProps = {},
  size?: WidgetDraft['size'],
): WidgetDraft {
  return {
    key,
    widget,
    role,
    ...(size ? { size } : {}),
    ...(Object.keys(props).length > 0 ? { props } : {}),
  }
}

function clockBlock(role: 'header' | 'footer' = 'header'): WidgetDraft {
  return block(`clock-${role}`, 'clock', role, { format: 'HH:mm', showDate: role === 'header' })
}

function titleFor(prompt: string): string {
  const cleaned = prompt.replace(/[，。！？、,.!?：:\s]+/g, '').slice(0, 18)
  return cleaned || 'AI 生成的屏'
}

function primaryBlock(prompt: string): WidgetDraft {
  if (/记事本|笔记|留言本|一页|那页|这页/.test(prompt)) {
    return block('notebook', 'notebook', 'main', {
      notebookId: 'default',
      mode: 'page',
      title: '记事本',
      emptyText: '还没有内容',
    }, 'hero')
  }
  if (/日程|课表|时间轴|安排/.test(prompt)) {
    return block('agenda', 'agenda', 'main', {
      view: 'day',
      date: '',
      days: 3,
      maxItems: 8,
      title: '今日日程',
      emptyText: '今天没有安排',
    }, 'hero')
  }
  if (/待办|清单|要做|任务|出门要带/.test(prompt)) {
    return block('todo', 'todo', 'main', {
      listId: 'default',
      view: 'today',
      showCount: true,
      emptyText: '今天还没有安排',
    }, 'hero')
  }
  if (/日历|月历|本月|考试日期/.test(prompt)) {
    return block('calendar', 'calendar', 'main', {
      source: 'events',
      firstDayOfWeek: 1,
      highlightToday: true,
    }, 'hero')
  }
  if (/照片墙|相框墙|合照墙|拼贴/.test(prompt)) {
    return block('photo-wall', 'photo-wall', 'main', {
      albumId: 'default',
      maxPhotos: 4,
      columns: 2,
      gap: 'sm',
      fit: 'cover',
      mode: 'fixed',
      emptyText: '还没有照片',
    }, 'hero')
  }
  if (/照片|相册|相框|合照|相册墙/.test(prompt)) {
    return block('album', 'album', 'main', {
      albumId: 'default',
      mode: 'carousel',
      intervalSec: 10,
      showCaption: true,
      emptyText: '还没有照片',
    }, 'hero')
  }
  // 信息板 / 公告优先于天气：组合指令里的主组件是信息板，天气只作副组件。
  if (/公告|通知|留言|欢迎回家|信息板/.test(prompt)) {
    return block('board', 'board', 'main', {
      source: 'static',
      text: prompt.replace(/\s+/g, '').slice(0, 40),
    })
  }
  if (/天气/.test(prompt)) {
    return block('weather', 'weather', 'main', { cityId: '' })
  }
  if (/投票|吃什么|选一个/.test(prompt)) {
    return block('vote', 'vote', 'main', {
      question: '今晚吃什么',
      options: '面\n饭\n沙拉',
    })
  }
  if (/倒计时|考研|毕业|生日|还有多少天/.test(prompt)) {
    return block('countdown', 'countdown', 'main', {
      label: '倒计时',
      target: '2026-12-31',
      style: 'big',
    }, 'hero')
  }
  if (/值日|列表|三件事|购物|菜单/.test(prompt)) {
    return block('list', 'list', 'main', {
      title: '清单',
      items: '待补充 1\n待补充 2',
    })
  }
  if (/专注|番茄|计时/.test(prompt)) {
    return block('timer', 'timer', 'main', {
      mode: /番茄/.test(prompt) ? 'pomodoro' : 'countdown',
      label: '专注',
    }, 'hero')
  }
  if (/谁在|几个人|门牌/.test(prompt)) {
    return block('presence', 'presence', 'main', { show: 'list' })
  }
  if (/聊天墙|聊天记录|消息墙|大家的话/.test(prompt)) {
    return block('chat-wall', 'chat-wall', 'main', {
      maxMessages: 12,
      filter: 'all',
      showAvatar: true,
      showTime: true,
      emptyText: '还没有人说话',
    }, 'hero')
  }
  if (/画板|白板|涂鸦|随手画/.test(prompt)) {
    return block('drawing', 'drawing', 'main', {
      drawingId: 'default',
      strokeWidth: 4,
      color: 'accent',
      background: 'surface',
      emptyText: '在控制端画点什么',
    }, 'hero')
  }
  if (/语音|录音/.test(prompt)) {
    return block('voice-note', 'voice-note', 'main', {
      noteId: 'default',
      maxDurationSec: 30,
      showWaveform: true,
      emptyText: '还没有语音留言',
    })
  }
  if (/每日一句|正能量|座右铭/.test(prompt)) {
    return block('daily-quote', 'daily-quote', 'main', {
      libraryId: 'default',
      mode: 'daily',
      showAuthor: true,
      emptyText: '今天还没有句子',
    })
  }
  if (/几点|时钟|时间|日期|星期/.test(prompt)) {
    return block('clock', 'clock', 'main', {
      format: 'HH:mm',
      showDate: true,
      showWeekday: true,
    }, 'hero')
  }
  return block('note', 'note', 'main', {
    text: '今晚早点睡，明天再说',
  })
}

function draftForPrompt(prompt: string): DslDraft {
  const primary = primaryBlock(prompt)
  const widget = primary.widget
  const secondary: WidgetDraft[] = []

  if (widget !== 'clock' && widget !== 'album' && widget !== 'calendar' && widget !== 'notebook') {
    secondary.push(clockBlock('header'))
  }
  if (widget === 'album' || widget === 'calendar') {
    secondary.push(clockBlock('footer'))
  }
  // 组合指令（例如「信息板加今日天气」）需要把第二个组件也带上。
  if (widget !== 'weather' && /天气/.test(prompt)) {
    secondary.push(block('weather', 'weather', 'aside', { cityId: '' }))
  }

  return {
    title: titleFor(prompt),
    theme: { id: themeFor(prompt) },
    density: /少一点|精简|考试/.test(prompt)
      ? 'compact'
      : /多一点|丰富/.test(prompt)
        ? 'spacious'
        : 'comfortable',
    fontScale: /放大|大一点|大字/.test(prompt) ? 1.15 : 1,
    blocks: [primary, ...secondary],
  }
}

export function mockCompileRaw(prompt: string): string {
  if (/invalid/i.test(prompt)) return '这不是 JSON，也没有花括号'
  return JSON.stringify(draftForPrompt(prompt))
}

/** 修改类 mock：只输出受限 patch，保留文档其余内容。 */
export function mockPatchRaw(prompt: string, doc: ScreenDoc): string {
  if (/invalid/i.test(prompt)) return '这不是 JSON patch'

  const firstId = doc.blocks[0]?.id
  const clockId = doc.blocks.find((item) => item.widget === 'clock')?.id
  const ops: PatchOp[] = []

  if (/标题|title/i.test(prompt)) {
    ops.push({ op: 'replace', path: '/title', value: '欢迎回家' })
  } else if (/强调色|主色|蓝色/.test(prompt)) {
    ops.push({ op: 'replace', path: '/theme/accent', value: '#7DD3FC' })
  } else if (/12\s*小时|十二小时|hour12/i.test(prompt) && clockId) {
    ops.push({ op: 'replace', path: `/blocks/${clockId}/props/hour12`, value: true })
  } else if (/1\.2/.test(prompt)) {
    ops.push({ op: 'replace', path: '/fontScale', value: 1.2 })
  } else if (/宽松/.test(prompt)) {
    ops.push({ op: 'replace', path: '/density', value: 'spacious' })
  } else if (/暖|暖一点/.test(prompt)) {
    ops.push({ op: 'replace', path: '/theme/id', value: 'home-warm' })
  } else if (/暗|深夜|夜间|别太亮/.test(prompt)) {
    ops.push({ op: 'replace', path: '/theme/id', value: 'midnight' })
  } else if (/冷|工位/.test(prompt)) {
    ops.push({ op: 'replace', path: '/theme/id', value: 'desk-cool' })
  } else if (/少一点|精简/.test(prompt)) {
    ops.push({ op: 'replace', path: '/density', value: 'compact' })
  } else if (/多一点|丰富/.test(prompt)) {
    ops.push({ op: 'replace', path: '/density', value: 'spacious' })
  } else if (/放大|大一点|字号/.test(prompt)) {
    ops.push({ op: 'replace', path: '/fontScale', value: 1.15 })
  } else if (/缩小|小一点/.test(prompt)) {
    ops.push({ op: 'replace', path: '/fontScale', value: 0.9 })
  } else if (/留言|文案|文字/.test(prompt) && firstId) {
    ops.push({
      op: 'replace',
      path: `/blocks/${firstId}/props/text`,
      value: '换一句想在屏上看到的话',
    })
  } else {
    ops.push({ op: 'replace', path: '/density', value: 'compact' })
  }

  return JSON.stringify(ops)
}
