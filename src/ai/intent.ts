import type { Intent } from './types'

/**
 * 动作类必须是“只表达状态”的短句；修改类只针对当前这块屏做调整。
 * 其余输入一律进入造屏，避免把陌生表达误判成动作而丢掉用户的真实意图。
 */
const ACTION_PATTERNS: RegExp[] = [
  /^(我)?(回来|到|在)(了|啦)?$/,
  /^(我)?(出门|走|离开)(了|啦)?$/,
  /^(我)?(睡|睡觉|休息)(了|啦)?$/,
  /^(我)?(到家)(了|啦)?$/,
  /^(晚安|早安)$/,
]

const MODIFY_PATTERNS: RegExp[] = [
  /放大|缩小|大一点|小一点|字体|字号/,
  /换个?配色|配色|颜色|主题|暖一点|冷一点|亮一点|暗一点/,
  /东西少一点|东西多一点|少一点|多一点|精简/,
  /换成|改成/,
]

export function classifyIntent(prompt: string): Intent {
  const normalized = prompt.trim().replace(/[。！!？?，,\s]/g, '')
  if (!normalized) return 'build'

  if (ACTION_PATTERNS.some((pattern) => pattern.test(normalized))) return 'action'
  if (MODIFY_PATTERNS.some((pattern) => pattern.test(prompt))) return 'modify'
  return 'build'
}
