import { describe, expect, it } from 'vitest'
import {
  failureMessage,
  initialJoinState,
  isCodeComplete,
  joinReducer,
  normalizeCode,
  resolveDisplayAccess,
  suggestsNewCode,
} from '../../src/core/display/join'
import type { JoinState } from '../../src/core/display/join'

function submitting(code: string): JoinState {
  return joinReducer(joinReducer(initialJoinState(), { type: 'code', code }), { type: 'submit' })
}

describe('配对码输入', () => {
  it('只保留数字并截断到 6 位', () => {
    expect(normalizeCode('38a4 51')).toBe('38451')
    expect(normalizeCode('123456789')).toBe('123456')
    expect(normalizeCode('abc')).toBe('')
  })

  it('只有 6 位才允许提交', () => {
    expect(isCodeComplete('12345')).toBe(false)
    expect(isCodeComplete('123456')).toBe(true)
  })

  it('提交中不接受改码，避免请求与界面不一致', () => {
    const state = submitting('123456')
    expect(state.phase).toBe('submitting')
    expect(joinReducer(state, { type: 'code', code: '654321' })).toBe(state)
  })
})

describe('加入流程状态机', () => {
  it('位数不足时提交不改变状态', () => {
    const state = joinReducer(initialJoinState(), { type: 'code', code: '123' })
    expect(joinReducer(state, { type: 'submit' })).toBe(state)
  })

  it('提交成功后进入 joined 并记录空间', () => {
    const state = submitting('123456')
    expect(state.attempt).toBe(1)

    const joined = joinReducer(state, { type: 'joined', spaceId: 'abcd1234' })
    expect(joined.phase).toBe('joined')
    expect(joined.spaceId).toBe('abcd1234')
    expect(joined.failure).toBeNull()
  })

  it('失败后可以原码重试，次数递增', () => {
    const failed = joinReducer(submitting('123456'), { type: 'failed', reason: 'offline' })
    expect(failed.phase).toBe('failed')
    expect(failureMessage(failed.failure!)).toContain('网络')

    const retried = joinReducer(failed, { type: 'retry' })
    expect(retried.phase).toBe('submitting')
    expect(retried.attempt).toBe(2)
    expect(retried.failure).toBeNull()
  })

  it('失败后改码会回到可提交状态', () => {
    const failed = joinReducer(submitting('123456'), { type: 'failed', reason: 'expired_code' })
    const edited = joinReducer(failed, { type: 'code', code: '654321' })
    expect(edited.phase).toBe('idle')
    expect(edited.failure).toBeNull()
    expect(edited.code).toBe('654321')
  })

  it('非提交态收到成功或失败事件时忽略，避免乱序覆盖', () => {
    const idle = initialJoinState()
    expect(joinReducer(idle, { type: 'joined', spaceId: 'x' })).toBe(idle)
    expect(joinReducer(idle, { type: 'failed', reason: 'server' })).toBe(idle)
  })

  it('过期与无效码提示换码，网络与服务错误直接重试', () => {
    expect(suggestsNewCode('expired_code')).toBe(true)
    expect(suggestsNewCode('invalid_code')).toBe(true)
    expect(suggestsNewCode('offline')).toBe(false)
    expect(suggestsNewCode('server')).toBe(false)
    expect(suggestsNewCode(null)).toBe(false)
  })

  it('每种失败都有明确文案', () => {
    const reasons = [
      'offline',
      'invalid_code',
      'expired_code',
      'unauthorized',
      'space_missing',
      'server',
      'invalid_response',
    ] as const
    for (const reason of reasons) {
      expect(failureMessage(reason).length).toBeGreaterThan(4)
    }
  })
})

describe('显示端启动入口判定', () => {
  it('已有令牌时优先进入运行时（Web 深链与 App 重启同一条路径）', () => {
    expect(
      resolveDisplayAccess({
        native: true,
        storedMode: null,
        hasSession: true,
        code: null,
      }),
    ).toEqual({ kind: 'runtime', mode: 'joined' })
  })

  it('App 首次打开且没有令牌时停在选择页', () => {
    expect(
      resolveDisplayAccess({ native: true, storedMode: null, hasSession: false, code: null }),
    ).toEqual({ kind: 'gate', reason: 'first-run' })
  })

  it('地址栏配对码优先于本机选择，Web 扫码入口仍可用', () => {
    expect(
      resolveDisplayAccess({
        native: false,
        storedMode: 'single',
        hasSession: false,
        code: '38a4512',
      }),
    ).toEqual({ kind: 'join', code: '384512' })
  })

  it('曾加入但令牌丢失时提示重新加入', () => {
    expect(
      resolveDisplayAccess({ native: true, storedMode: 'joined', hasSession: false, code: null }),
    ).toEqual({ kind: 'gate', reason: 'session-lost' })
  })

  it('Web 未加入时保持原有单机行为，不强制选择', () => {
    expect(
      resolveDisplayAccess({ native: false, storedMode: null, hasSession: false, code: null }),
    ).toEqual({ kind: 'runtime', mode: 'single' })
  })

  it('已选单机后重载直接进入单机', () => {
    expect(
      resolveDisplayAccess({ native: true, storedMode: 'single', hasSession: false, code: null }),
    ).toEqual({ kind: 'runtime', mode: 'single' })
  })
})
