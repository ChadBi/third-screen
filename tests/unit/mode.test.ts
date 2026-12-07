import { describe, expect, it } from 'vitest'
import type { ModeEvent, ScreenSpec } from '../../src/core/model'
import {
  MAX_MODE_HISTORY,
  createPresetMode,
  normalizeMode,
  reduceRoom,
} from '../../src/core/room'
import type { RoomSnapshot } from '../../src/core/room'
import { createSeedSpace, createSeedSpec } from '../../src/data/seed'

function seedSnapshot(): RoomSnapshot {
  const space = createSeedSpace(1_700_000_000_000)
  const spec = createSeedSpec(space)
  return { space, spec, mode: createPresetMode(spec), events: [] }
}

function aiSpec(text: string): ScreenSpec {
  const spec = createSeedSpec()
  spec.meta.title = 'AI 生成的屏'
  spec.slots.main = [
    {
      id: 'w-ai-main',
      type: 'note',
      slot: 'main',
      props: { text },
      visibility: 'space',
    },
  ]
  return spec
}

function modeEvent(id: string, spec: ScreenSpec, source: 'ai' | 'manual' = 'ai'): ModeEvent {
  return {
    id,
    type: 'mode',
    authorId: 'm1',
    createdAt: 1_700_000_000_000,
    priority: 'normal',
    visibility: 'space',
    payload: { spec, title: '新屏', prompt: '测试', source },
  }
}

describe('Mode 持久化', () => {
  it('mode 事件同时更新 spec、版本与历史', () => {
    const before = seedSnapshot()
    const next = reduceRoom(before, modeEvent('m-1', aiSpec('第一版')))

    expect(next.spec.slots.main[0]?.props.text).toBe('第一版')
    expect(next.mode?.version).toBe(2)
    expect(next.mode?.source).toBe('ai')
    expect(next.mode?.history).toHaveLength(1)
    expect(next.mode?.history[0]).toStrictEqual(before.spec)
  })

  it('历史最多保留 10 版', () => {
    let snapshot = seedSnapshot()

    for (let index = 0; index < MAX_MODE_HISTORY + 3; index += 1) {
      snapshot = reduceRoom(snapshot, modeEvent(`m-${index}`, aiSpec(`第 ${index} 版`)))
    }

    expect(snapshot.mode?.history).toHaveLength(MAX_MODE_HISTORY)
    expect(snapshot.mode?.version).toBe(MAX_MODE_HISTORY + 4)
  })

  it('非法 spec 不改变房间状态', () => {
    const before = seedSnapshot()
    const broken = aiSpec('坏屏')
    broken.slots.main[0].props.text = '超长'.repeat(60)

    const next = reduceRoom(before, modeEvent('m-bad', broken))
    expect(next).toBe(before)
  })

  it('旧快照缺少 mode 时用当前 spec 构造 preset 版本', () => {
    const spec = createSeedSpec()
    const mode = normalizeMode(null, spec)

    expect(mode.source).toBe('preset')
    expect(mode.version).toBe(1)
    expect(mode.spec).toBe(spec)
    expect(mode.history).toEqual([])
  })

  it('损坏的 mode 回退为 preset', () => {
    const spec = createSeedSpec()
    const broken = { ...createPresetMode(spec), spec: { version: '2.0' } }
    const mode = normalizeMode(broken as never, spec)

    expect(mode.source).toBe('preset')
    expect(mode.version).toBe(1)
  })
})
