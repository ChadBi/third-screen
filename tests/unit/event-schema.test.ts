import { describe, expect, it } from 'vitest'
import { isShareableEvent } from '../../src/core/room'
import { safeValidateSpaceEvent } from '../../src/core/schema'

const base = {
  id: 'e-1',
  authorId: 'm1',
  createdAt: 1_700_000_000_000,
  priority: 'normal' as const,
  visibility: 'space' as const,
}

describe('spaceEventSchema', () => {
  it('接受合法留言', () => {
    expect(
      safeValidateSpaceEvent({ ...base, type: 'message', payload: { text: '今晚关窗' } }),
    ).toBe(true)
  })

  it('接受带 eta 的在场状态', () => {
    expect(
      safeValidateSpaceEvent({
        ...base,
        type: 'presence',
        payload: { memberId: 'm2', presence: 'away', eta: 1_700_000_100_000 },
      }),
    ).toBe(true)
  })

  it('拒绝空留言', () => {
    expect(safeValidateSpaceEvent({ ...base, type: 'message', payload: { text: '   ' } })).toBe(
      false,
    )
  })

  it('拒绝未知在场状态', () => {
    expect(
      safeValidateSpaceEvent({
        ...base,
        type: 'presence',
        payload: { memberId: 'm2', presence: 'online' },
      }),
    ).toBe(false)
  })

  it('接受成员移除与规则更新事件', () => {
    expect(
      safeValidateSpaceEvent({
        ...base,
        type: 'member',
        payload: { memberId: 'm2', action: 'remove' },
      }),
    ).toBe(true)

    expect(
      safeValidateSpaceEvent({
        ...base,
        type: 'rules',
        payload: {
          rules: {
            quietStart: '23:00',
            quietEnd: '07:00',
            mainHoldMs: 60_000,
            tickerIntervalMs: 20_000,
          },
        },
      }),
    ).toBe(true)
  })

  it('拒绝非法规则时间', () => {
    expect(
      safeValidateSpaceEvent({
        ...base,
        type: 'rules',
        payload: {
          rules: {
            quietStart: '25:00',
            quietEnd: '07:00',
            mainHoldMs: 60_000,
            tickerIntervalMs: 20_000,
          },
        },
      }),
    ).toBe(false)
  })

  it('接受合法的清空事件，拒绝非法屏', () => {
    const spec = {
      version: '1.0',
      meta: { title: '今天', tone: 'calm', refresh: 60 },
      theme: { mode: 'dorm-night', fontScale: 1, density: 'normal' },
      slots: { header: [], main: [], ticker: [], footer: [] },
    }

    expect(
      safeValidateSpaceEvent({ ...base, type: 'reset', payload: { spec } }),
    ).toBe(true)

    expect(
      safeValidateSpaceEvent({ ...base, type: 'reset', payload: { spec: { version: '2.0' } } }),
    ).toBe(false)
  })

  it('private 内容不允许上云', () => {
    const event = {
      ...base,
      visibility: 'private' as const,
      type: 'message' as const,
      payload: { text: '只给自己看' },
    }

    expect(safeValidateSpaceEvent(event)).toBe(true)
    expect(isShareableEvent(event)).toBe(false)
  })
})
