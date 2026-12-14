import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  addStroke,
  appendPoint,
  drawingView,
  emptyDrawing,
  removeLastStroke,
  strokeColorVar,
} from '../core/drawing'
import type { DrawingPayload, DrawingPoint } from '../core/drawing'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { saveDrawing, useDrawing } from '../data/client/drawings'
import { drawingManifest } from './drawing/manifest'
import type { DrawingProps } from './drawing/manifest'

interface DrawingWidgetProps {
  props: WidgetProps
  role: LayoutRole
  size?: SizeClass
  perfTier: PerfTier
  mode: 'display' | 'control'
  canWrite: boolean
  silent: boolean
  screenId?: string
}

const MIN_POINT_DISTANCE = 0.004

export function DrawingWidget(input: DrawingWidgetProps) {
  const parsed = drawingManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="画板配置无效" />
  return <DrawingContent {...input} value={parsed.data} />
}

function DrawingContent({
  value,
  perfTier,
  mode,
  canWrite,
  silent,
}: DrawingWidgetProps & { value: DrawingProps }) {
  const { record, status } = useDrawing(value.drawingId)
  const [payload, setPayload] = useState<DrawingPayload>(emptyDrawing)
  const [drawing, setDrawing] = useState(false)
  const dirtyRef = useRef(false)
  const drawingRef = useRef(false)
  const payloadRef = useRef<DrawingPayload>(emptyDrawing())
  const frameRef = useRef<number | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  /** 指针事件可能每秒几十次；按帧合批，低端机不因每点重渲染掉帧。 */
  const queuePaint = useCallback(() => {
    if (frameRef.current !== null) return
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null
      setPayload(payloadRef.current)
    })
  }, [])

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current)
    }
  }, [])

  useEffect(() => {
    if (drawingRef.current) return
    if (record) {
      setPayload(record.data)
      payloadRef.current = record.data
    } else if (status === 'ready') {
      const blank = emptyDrawing()
      setPayload(blank)
      payloadRef.current = blank
    }
  }, [record, status])

  useEffect(() => {
    payloadRef.current = payload
  }, [payload])

  const view = useMemo(() => drawingView(payload, perfTier), [payload, perfTier])
  const background = value.background === 'surface' ? 'var(--surface)' : 'var(--bg)'
  const canDraw = mode === 'control' || canWrite
  const drawable = canDraw && !silent

  // Canvas 只负责回放：DPR 低配固定 1，绘制按帧合批。
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const render = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = perfTier === 'low' ? 1 : Math.min(2, window.devicePixelRatio || 1)
      const width = Math.max(1, Math.round(rect.width * dpr))
      const height = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height

      const context = canvas.getContext('2d')
      if (!context) return
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, rect.width, rect.height)
      const unit = Math.max(1, Math.min(rect.width, rect.height))
      context.lineCap = 'round'
      context.lineJoin = 'round'

      for (const stroke of view.strokes) {
        if (stroke.p.length === 0) continue
        context.strokeStyle = strokeColorVar(stroke.c)
        context.lineWidth = Math.max(1, (stroke.w / 400) * unit)
        context.beginPath()
        const [first, ...rest] = stroke.p
        context.moveTo(first[0] * rect.width, first[1] * rect.height)
        for (const point of rest) context.lineTo(point[0] * rect.width, point[1] * rect.height)
        if (rest.length === 0) context.lineTo(first[0] * rect.width + 0.1, first[1] * rect.height)
        context.stroke()
      }
    }

    const frame = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(frame)
  }, [view, perfTier])

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): DrawingPoint | null => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    return [(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height]
  }

  const persist = useCallback(async () => {
    if (!dirtyRef.current) return
    dirtyRef.current = false
    await saveDrawing(value.drawingId, payloadRef.current)
  }, [value.drawingId])

  useEffect(() => {
    const flush = () => {
      if (dirtyRef.current) void persist()
    }
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [persist])

  const handleDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawable) return
    const point = pointFromEvent(event)
    if (!point) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingRef.current = true
    setDrawing(true)

    const next = addStroke(payloadRef.current, {
      c: value.color,
      w: value.strokeWidth,
      p: [point],
    })
    payloadRef.current = next
    dirtyRef.current = true
    queuePaint()
  }

  const handleMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !drawable) return
    const point = pointFromEvent(event)
    if (!point) return
    const last = payloadRef.current.strokes[payloadRef.current.strokes.length - 1]?.p.at(-1)
    if (last) {
      const dx = point[0] - last[0]
      const dy = point[1] - last[1]
      if (dx * dx + dy * dy < MIN_POINT_DISTANCE * MIN_POINT_DISTANCE) return
    }
    const next = appendPoint(payloadRef.current, point)
    if (next === payloadRef.current) return
    payloadRef.current = next
    dirtyRef.current = true
    queuePaint()
  }

  const handleUp = () => {
    if (!drawingRef.current) return
    drawingRef.current = false
    setDrawing(false)
    void persist()
  }

  const canClear = mode === 'control' || value.allowClearOnDisplay

  const clear = async () => {
    if (!canClear) return
    const blank = emptyDrawing()
    payloadRef.current = blank
    setPayload(blank)
    dirtyRef.current = false
    await saveDrawing(value.drawingId, blank)
  }

  const undo = () => {
    if (!drawable) return
    const next = removeLastStroke(payloadRef.current)
    payloadRef.current = next
    dirtyRef.current = true
    queuePaint()
    void persist()
  }

  if (status === 'loading') {
    return <div className="h-full w-full" style={{ background }} aria-hidden="true" />
  }
  if (status === 'error') return <Hint text="画板暂不可用" />

  return (
    <div className="relative h-full w-full min-w-0 overflow-hidden" style={{ background }}>
      <canvas
        ref={canvasRef}
        className="h-full w-full touch-none"
        style={{ touchAction: 'none', cursor: drawable ? 'crosshair' : 'default' }}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onPointerLeave={handleUp}
        aria-label="画板"
      />

      {view.strokes.length === 0 && !drawing ? (
        <p
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-[var(--muted)]"
          style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
        >
          {value.emptyText || '在控制端画点什么'}
        </p>
      ) : null}

      {drawable ? (
        <div className="absolute bottom-[1vh] right-[1vw] flex gap-[1vw]">
          <button
            type="button"
            onClick={undo}
            disabled={view.strokes.length === 0}
            className="min-h-8 rounded-full bg-[var(--surface)] px-[0.8em] text-[var(--muted)] disabled:opacity-40"
            style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
          >
            撤销
          </button>
          <button
            type="button"
            onClick={() => void clear()}
            className="min-h-8 rounded-full bg-[var(--surface)] px-[0.8em] text-[var(--muted)]"
            style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
          >
            清空
          </button>
        </div>
      ) : canClear ? (
        <button
          type="button"
          onClick={() => void clear()}
          className="absolute bottom-[1vh] right-[1vw] min-h-8 rounded-full bg-[var(--surface)] px-[0.8em] text-[var(--muted)]"
          style={{ fontSize: 'calc(1.9 * var(--fsu))' }}
        >
          清空
        </button>
      ) : null}
    </div>
  )
}

function Hint({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
