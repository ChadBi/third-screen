/**
 * 显示端「加入空间」的纯逻辑：配对码状态机与启动入口判定。
 * 不依赖 React、浏览器与网络，便于单测覆盖全部失败分支。
 */

export type JoinFailureReason =
  | 'offline'
  | 'invalid_code'
  | 'expired_code'
  | 'unauthorized'
  | 'space_missing'
  | 'server'
  | 'invalid_response'

export type JoinPhase = 'idle' | 'submitting' | 'joined' | 'failed'

export interface JoinState {
  phase: JoinPhase
  code: string
  /** 提交次数，用于界面上区分「首次」与「重试」。 */
  attempt: number
  failure: JoinFailureReason | null
  spaceId: string | null
}

export type JoinEvent =
  | { type: 'code'; code: string }
  | { type: 'submit' }
  | { type: 'joined'; spaceId: string }
  | { type: 'failed'; reason: JoinFailureReason }
  | { type: 'retry' }
  | { type: 'reset' }

export const JOIN_CODE_LENGTH = 6

const FAILURE_MESSAGES: Record<JoinFailureReason, string> = {
  offline: '连不上云端，请检查网络后重试；屏幕会保留最后一帧',
  invalid_code: '配对码无效，请核对控制端「云端空间」里的 6 位数字',
  expired_code: '配对码已过期（10 分钟有效），请在控制端换一个新码后重试',
  unauthorized: '空间令牌已失效，请让控制端换一个新配对码',
  space_missing: '空间不存在或已被删除，请让控制端重新创建',
  server: '云端服务暂不可用，请稍后重试',
  invalid_response: '云端返回的数据不合法，请重试',
}

/** 只保留数字并截断到 6 位：输入法、粘贴、扫码文本都收敛到同一形态。 */
export function normalizeCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, JOIN_CODE_LENGTH)
}

export function isCodeComplete(code: string): boolean {
  return code.length === JOIN_CODE_LENGTH
}

export function initialJoinState(code = ''): JoinState {
  return {
    phase: 'idle',
    code: normalizeCode(code),
    attempt: 0,
    failure: null,
    spaceId: null,
  }
}

/** 同一设备重复提交同一个码时仍要能重试，所以失败后不锁死输入。 */
export function joinReducer(state: JoinState, event: JoinEvent): JoinState {
  switch (event.type) {
    case 'code': {
      if (state.phase === 'submitting') return state
      const code = normalizeCode(event.code)
      if (code === state.code && state.phase !== 'failed') return state
      return { ...state, phase: 'idle', code, failure: null, spaceId: null }
    }

    case 'submit': {
      if (state.phase === 'submitting' || state.phase === 'joined') return state
      if (!isCodeComplete(state.code)) return state
      return { ...state, phase: 'submitting', attempt: state.attempt + 1, failure: null }
    }

    case 'joined': {
      if (state.phase !== 'submitting') return state
      return { ...state, phase: 'joined', failure: null, spaceId: event.spaceId }
    }

    case 'failed': {
      if (state.phase !== 'submitting') return state
      return { ...state, phase: 'failed', failure: event.reason }
    }

    case 'retry': {
      if (state.phase !== 'failed' || !isCodeComplete(state.code)) return state
      return { ...state, phase: 'submitting', attempt: state.attempt + 1, failure: null }
    }

    case 'reset':
      return initialJoinState()

    default:
      return state
  }
}

/** 所有失败都给一句可执行的下一步，不出现「未知错误」。 */
export function failureMessage(reason: JoinFailureReason): string {
  return FAILURE_MESSAGES[reason]
}

/** 过期 / 无效码重试同一串数字通常无效，提示用户换码；其余失败直接重试。 */
export function suggestsNewCode(reason: JoinFailureReason | null): boolean {
  return reason === 'expired_code' || reason === 'invalid_code' || reason === 'unauthorized'
}

export type StoredDisplayMode = 'single' | 'joined'

export interface DisplayAccessInput {
  native: boolean
  storedMode: StoredDisplayMode | null
  hasSession: boolean
  /** 地址栏里的配对码（Web 扫码/深链入口）。 */
  code: string | null
}

export type DisplayAccessGateReason = 'first-run' | 'session-lost'

export type DisplayAccess =
  /** 首次打开：先选单机或加入空间；session-lost 表示本机曾加入但令牌丢了。 */
  | { kind: 'gate'; reason: DisplayAccessGateReason }
  /** 带配对码进入：直接走加入流程。 */
  | { kind: 'join'; code: string }
  | { kind: 'runtime'; mode: StoredDisplayMode }

/**
 * 启动入口判定：
 * - 已有令牌永远优先（Web 的 /display?space&token 与 App 重启都靠它）；
 * - 其次看地址栏配对码（Web 扫码入口，不依赖 WebView 路径）；
 * - App 首次打开停在选择页，Web 未加入时保持原有单机行为。
 */
export function resolveDisplayAccess(input: DisplayAccessInput): DisplayAccess {
  if (input.hasSession) return { kind: 'runtime', mode: 'joined' }

  const code = normalizeCode(input.code ?? '')
  if (isCodeComplete(code)) return { kind: 'join', code }

  if (input.storedMode === 'joined') return { kind: 'gate', reason: 'session-lost' }
  if (input.storedMode === 'single') return { kind: 'runtime', mode: 'single' }
  if (input.native) return { kind: 'gate', reason: 'first-run' }

  return { kind: 'runtime', mode: 'single' }
}
