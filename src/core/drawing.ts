import type { PerfTier } from './spec/types'

/**
 * 画板（D053）：0–1 归一化笔迹 JSON，分辨率无关；整幅同步、整幅 LWW。
 * 单幅 ≤ 500 笔 / 8,000 点 / 24 KB；低配只回放最近 200 笔。
 */
export type DrawingColor = 'accent' | 'text' | 'muted'

export type DrawingPoint = [number, number]

export interface DrawingStroke {
  /** 令牌色，不允许任意 hex。 */
  c: DrawingColor
  w: number
  p: DrawingPoint[]
}

export interface DrawingPayload {
  v: 1
  w: 1
  h: 1
  strokes: DrawingStroke[]
}

/** 本机存储与同步投影共用同一条记录；id 即 drawingId。 */
export interface DrawingRecord {
  id: string
  data: DrawingPayload
  updatedAt: number
  actorId: string
}

export const DRAWING_MAX_BYTES = 24 * 1024
export const DRAWING_MAX_STROKES = 500
export const DRAWING_MAX_POINTS = 8_000
export const DRAWING_LOW_MAX_STROKES = 200
export const DRAWING_MIN_WIDTH = 2
export const DRAWING_MAX_WIDTH = 12

const COLORS: DrawingColor[] = ['accent', 'text', 'muted']

export function emptyDrawing(): DrawingPayload {
  return { v: 1, w: 1, h: 1, strokes: [] }
}

function byteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length
  return value.length
}

export function serializeDrawing(payload: DrawingPayload): string {
  return JSON.stringify(payload)
}

export function drawingBytes(payload: DrawingPayload): number {
  return byteLength(serializeDrawing(payload))
}

export function clampPoint(x: number, y: number): DrawingPoint | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]
}

function clampWidth(value: unknown): number {
  const width = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 4
  return Math.min(DRAWING_MAX_WIDTH, Math.max(DRAWING_MIN_WIDTH, width))
}

function sanitizeStroke(input: unknown): DrawingStroke | null {
  if (typeof input !== 'object' || input === null) return null
  const raw = input as { c?: unknown; w?: unknown; p?: unknown }
  if (!Array.isArray(raw.p)) return null

  const points: DrawingPoint[] = []
  for (const point of raw.p) {
    if (!Array.isArray(point) || point.length < 2) continue
    const next = clampPoint(Number(point[0]), Number(point[1]))
    if (next) points.push(next)
  }
  if (points.length === 0) return null

  const color = COLORS.includes(raw.c as DrawingColor) ? (raw.c as DrawingColor) : 'accent'
  return { c: color, w: clampWidth(raw.w), p: points }
}

/** 从任意输入裁出合法笔迹；结构不对返回 null，局部非法则丢弃该笔。 */
export function parseDrawing(input: unknown): DrawingPayload | null {
  if (typeof input !== 'object' || input === null) return null
  const raw = input as { v?: unknown; strokes?: unknown }
  if (raw.v !== 1 || !Array.isArray(raw.strokes)) return null

  const strokes: DrawingStroke[] = []
  for (const item of raw.strokes) {
    const stroke = sanitizeStroke(item)
    if (stroke) strokes.push(stroke)
  }
  return trimDrawing({ v: 1, w: 1, h: 1, strokes })
}

export function parseDrawingJson(raw: string): DrawingPayload | null {
  try {
    return parseDrawing(JSON.parse(raw) as unknown)
  } catch {
    return null
  }
}

/**
 * 裁剪到硬上限：先砍笔数，再砍点数，最后按字节从最旧的笔开始丢。
 * 结果始终是合法 payload，避免写库或同步时被对端拒绝。
 */
export function trimDrawing(payload: DrawingPayload): DrawingPayload {
  let strokes = payload.strokes
    .map((stroke) => ({
      c: stroke.c,
      w: clampWidth(stroke.w),
      p: stroke.p.map((point) => clampPoint(point[0], point[1])).filter((point): point is DrawingPoint => point !== null),
    }))
    .filter((stroke) => stroke.p.length > 0)
    .slice(-DRAWING_MAX_STROKES)

  let points = strokes.reduce((sum, stroke) => sum + stroke.p.length, 0)
  while (points > DRAWING_MAX_POINTS && strokes.length > 0) {
    const first = strokes[0]
    const excess = points - DRAWING_MAX_POINTS
    if (first.p.length <= excess) {
      points -= first.p.length
      strokes = strokes.slice(1)
    } else {
      first.p = first.p.slice(excess)
      points -= excess
    }
  }

  let next: DrawingPayload = { v: 1, w: 1, h: 1, strokes }
  while (drawingBytes(next) > DRAWING_MAX_BYTES && next.strokes.length > 0) {
    next = { ...next, strokes: next.strokes.slice(1) }
  }
  return next
}

/** 追加一笔；超过上限时丢弃最旧的笔，保证当前这一笔完整。 */
export function addStroke(payload: DrawingPayload, stroke: DrawingStroke): DrawingPayload {
  const cleaned = sanitizeStroke(stroke)
  if (!cleaned) return payload
  return trimDrawing({ ...payload, strokes: [...payload.strokes, cleaned] })
}

/** 连续拖动时往最后一笔追加点；点或字节超限时返回原 payload。 */
export function appendPoint(payload: DrawingPayload, point: DrawingPoint): DrawingPayload {
  const next = clampPoint(point[0], point[1])
  const last = payload.strokes[payload.strokes.length - 1]
  if (!next || !last) return payload

  const strokes = payload.strokes.slice(0, -1).concat({ ...last, p: [...last.p, next] })
  const candidate: DrawingPayload = { ...payload, strokes }
  const points = strokes.reduce((sum, stroke) => sum + stroke.p.length, 0)
  if (points > DRAWING_MAX_POINTS || drawingBytes(candidate) > DRAWING_MAX_BYTES) return payload
  return candidate
}

export function removeLastStroke(payload: DrawingPayload): DrawingPayload {
  return { ...payload, strokes: payload.strokes.slice(0, -1) }
}

export interface DrawingView {
  strokes: DrawingStroke[]
  truncated: boolean
}

/** 低配只画最近 200 笔：保留最新内容比均匀抽样更可读。 */
export function drawingView(payload: DrawingPayload, perfTier: PerfTier): DrawingView {
  if (perfTier !== 'low') return { strokes: payload.strokes, truncated: false }
  const strokes = payload.strokes.slice(-DRAWING_LOW_MAX_STROKES)
  return { strokes, truncated: strokes.length < payload.strokes.length }
}

/** 整幅 LWW：只有严格更新的版本才覆盖当前画布。 */
export function newerDrawing<T extends { updatedAt: number }>(current: T | null, next: T): T {
  if (!current) return next
  return next.updatedAt >= current.updatedAt ? next : current
}

export function strokeColorVar(color: DrawingColor): string {
  return color === 'accent' ? 'var(--accent)' : color === 'text' ? 'var(--text)' : 'var(--muted)'
}
