import { describe, expect, it } from 'vitest'
import {
  DRAWING_MAX_BYTES,
  DRAWING_MAX_POINTS,
  DRAWING_MAX_STROKES,
  addStroke,
  appendPoint,
  drawingBytes,
  drawingView,
  emptyDrawing,
  newerDrawing,
  parseDrawing,
  parseDrawingJson,
  removeLastStroke,
  serializeDrawing,
  strokeColorVar,
  trimDrawing,
} from '../../src/core/drawing'
import type { DrawingPayload } from '../../src/core/drawing'
import { dataSourceById } from '../../src/core/data/sources'
import {
  applySyncOps,
  bootstrapSyncState,
  entityKey,
  projectDrawing,
  syncOpSchema,
} from '../../src/core/sync'
import { drawingManifest } from '../../src/widgets/drawing/manifest'

const STAMP = { l: 1, t: 1_000, a: 'dev-a' }

function point(i: number): [number, number] {
  return [i / 10_000, (i % 997) / 997]
}

function payloadWith(strokes: DrawingPayload['strokes']): DrawingPayload {
  return { v: 1, w: 1, h: 1, strokes }
}

function drawingValue(payload: DrawingPayload) {
  return { ...STAMP, v: serializeDrawing(payload) }
}

describe('drawing 配置与注册', () => {
  it('笔宽、id、颜色与低端属性都在范围内', () => {
    const parsed = drawingManifest.props.parse({})
    expect(parsed).toMatchObject({ drawingId: 'default', strokeWidth: 4, color: 'accent' })
    expect(drawingManifest.props.safeParse({ strokeWidth: 1 }).success).toBe(false)
    expect(drawingManifest.props.safeParse({ strokeWidth: 13 }).success).toBe(false)
    expect(drawingManifest.props.safeParse({ color: '#ff0000' }).success).toBe(false)
    expect(drawingManifest.props.safeParse({ drawingId: 'bad/id' }).success).toBe(false)
    expect(drawingManifest.props.safeParse({ style: 'x' }).success).toBe(false)
  })

  it('只允许 main、public 数据源、cost=2 且不申请图片', () => {
    expect(drawingManifest.roles).toEqual(['main'])
    expect(drawingManifest.data).toEqual(['drawing'])
    expect(dataSourceById('drawing')).toMatchObject({ privacy: 'public', requires: ['storage'] })
    expect(drawingManifest.perf).toEqual({ cost: 2, timers: 'none', images: false })
  })
})

describe('drawing 归一化与容量', () => {
  it('坐标夹到 0–1，非法点丢弃，颜色回退到 accent', () => {
    const parsed = parseDrawing({
      v: 1,
      strokes: [
        { c: 'nope', w: 99, p: [[-1, 2], [0.5, 0.5], ['x', 1]] },
        { c: 'muted', w: 2, p: [] },
      ],
    })
    expect(parsed).not.toBeNull()
    expect(parsed?.strokes).toHaveLength(1)
    expect(parsed?.strokes[0]?.c).toBe('accent')
    expect(parsed?.strokes[0]?.w).toBe(12)
    expect(parsed?.strokes[0]?.p).toEqual([
      [0, 1],
      [0.5, 0.5],
    ])
  })

  it('结构不对返回 null', () => {
    expect(parseDrawing(null)).toBeNull()
    expect(parseDrawing({ v: 2, strokes: [] })).toBeNull()
    expect(parseDrawing({ v: 1, strokes: 'x' })).toBeNull()
  })

  it('笔迹 ≤500 笔、点数 ≤8000、JSON ≤24 KB', () => {
    const manyStrokes = parseDrawing({
      v: 1,
      strokes: Array.from({ length: 620 }, (_, index) => ({ c: 'text', w: 3, p: [point(index)] })),
    })
    expect(manyStrokes?.strokes.length).toBeLessThanOrEqual(DRAWING_MAX_STROKES)
    expect(manyStrokes?.strokes.at(-1)?.p[0]).toEqual(point(619))

    const manyPoints = trimDrawing(
      payloadWith([
        { c: 'accent', w: 4, p: Array.from({ length: DRAWING_MAX_POINTS + 500 }, (_, i) => point(i)) },
      ]),
    )
    const points = manyPoints.strokes.reduce((sum, stroke) => sum + stroke.p.length, 0)
    expect(points).toBeLessThanOrEqual(DRAWING_MAX_POINTS)

    const bytes = trimDrawing(
      payloadWith(
        Array.from({ length: 500 }, (_, index) => ({
          c: 'accent' as const,
          w: 12,
          p: Array.from({ length: 40 }, (_, offset) => point(index * 40 + offset)),
        })),
      ),
    )
    expect(drawingBytes(bytes)).toBeLessThanOrEqual(DRAWING_MAX_BYTES)
  })

  it('追加笔迹超限时丢弃最旧的笔，保留最新内容', () => {
    let payload = payloadWith([])
    for (let index = 0; index < DRAWING_MAX_STROKES + 5; index += 1) {
      payload = addStroke(payload, { c: 'accent', w: 4, p: [point(index)] })
    }
    expect(payload.strokes.length).toBeLessThanOrEqual(DRAWING_MAX_STROKES)
    expect(payload.strokes.at(-1)?.p[0]).toEqual(point(DRAWING_MAX_STROKES + 4))
  })

  it('appendPoint 在点或字节超限时保持原 payload', () => {
    const empty = emptyDrawing()
    expect(appendPoint(empty, [0.5, 0.5])).toBe(empty)

    const full = payloadWith([
      { c: 'accent', w: 4, p: Array.from({ length: DRAWING_MAX_POINTS }, (_, i) => point(i)) },
    ])
    expect(appendPoint(full, [0.1, 0.1])).toBe(full)
  })

  it('低配只回放最近 200 笔，整幅 LWW 只接受更新的版本', () => {
    const payload = payloadWith(
      Array.from({ length: 260 }, (_, index) => ({ c: 'text' as const, w: 4, p: [point(index)] })),
    )
    const view = drawingView(payload, 'low')
    expect(view.strokes).toHaveLength(200)
    expect(view.truncated).toBe(true)
    expect(drawingView(payload, 'high').truncated).toBe(false)

    const older = { updatedAt: 1, id: 'a' }
    const newer = { updatedAt: 2, id: 'b' }
    expect(newerDrawing(older, newer).id).toBe('b')
    expect(newerDrawing(newer, older).id).toBe('b')
  })

  it('JSON 解析失败返回 null，成功后裁剪到上限', () => {
    expect(parseDrawingJson('nope')).toBeNull()
    expect(parseDrawingJson(JSON.stringify({ v: 2, strokes: [] }))).toBeNull()
    expect(parseDrawingJson(serializeDrawing(payloadWith([{ c: 'accent', w: 4, p: [[0.1, 0.2]] }])))?.strokes)
      .toHaveLength(1)
  })

  it('撤销一笔只移除最后一笔', () => {
    const payload = payloadWith([
      { c: 'accent', w: 4, p: [[0.1, 0.1]] },
      { c: 'text', w: 4, p: [[0.2, 0.2]] },
    ])
    const next = removeLastStroke(payload)
    expect(next.strokes).toHaveLength(1)
    expect(next.strokes[0]?.c).toBe('accent')
  })

  it('笔迹颜色只映射到语义令牌', () => {
    expect(strokeColorVar('accent')).toBe('var(--accent)')
    expect(strokeColorVar('text')).toBe('var(--text)')
    expect(strokeColorVar('muted')).toBe('var(--muted)')
  })
})

describe('drawing 同步（整幅 LWW）', () => {
  it('同步 schema 只接受合法笔迹 JSON', () => {
    const op = {
      id: 'op-1',
      domain: 'drawing',
      entityId: 'default',
      fields: { strokes: drawingValue(payloadWith([{ c: 'accent', w: 4, p: [[0.5, 0.5]] }])) },
    }
    expect(syncOpSchema.safeParse(op).success).toBe(true)
    expect(
      syncOpSchema.safeParse({ ...op, fields: { strokes: { ...STAMP, v: 'not-json' } } }).success,
    ).toBe(false)
    expect(
      syncOpSchema.safeParse({ ...op, fields: { strokes: { ...STAMP, v: 'x'.repeat(DRAWING_MAX_BYTES + 1) } } })
        .success,
    ).toBe(false)
    expect(
      syncOpSchema.safeParse({ ...op, fields: { text: { ...STAMP, v: '借道' } } }).success,
    ).toBe(false)
  })

  it('后保存的整幅覆盖前一幅，投影回同一份笔迹', () => {
    const first = payloadWith([{ c: 'accent', w: 4, p: [[0.1, 0.1]] }])
    const second = payloadWith([{ c: 'text', w: 6, p: [[0.2, 0.2]] }])
    const state = applySyncOps(emptySyncStateLike(), [
      {
        id: 'op-1',
        domain: 'drawing',
        entityId: 'default',
        fields: { strokes: drawingValue(first) },
      },
      {
        id: 'op-2',
        domain: 'drawing',
        entityId: 'default',
        fields: { strokes: { ...STAMP, l: 2, v: serializeDrawing(second) } },
      },
    ])
    const projected = projectDrawing(state.entities[entityKey('drawing', 'default')]!)
    expect(projected?.data.strokes[0]?.c).toBe('text')
  })

  it('本机已有画板在首次接入同步时成为初始状态', () => {
    const state = bootstrapSyncState([], [], [
      {
        id: 'default',
        data: payloadWith([{ c: 'muted', w: 2, p: [[0.3, 0.3]] }]),
        updatedAt: 42,
        actorId: 'dev-old',
      },
    ])
    const projected = projectDrawing(state.entities[entityKey('drawing', 'default')]!)
    expect(projected?.updatedAt).toBe(42)
    expect(projected?.actorId).toBe('dev-old')
  })
})

function emptySyncStateLike() {
  return { lamport: 0, entities: {}, seen: [] }
}
