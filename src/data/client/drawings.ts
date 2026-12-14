import { useCallback, useEffect, useState } from 'react'
import { emptyDrawing, parseDrawing, trimDrawing } from '../../core/drawing'
import type { DrawingPayload, DrawingRecord } from '../../core/drawing'
import { ME_ID } from '../seed'
import { idbGet, isMemoryMode, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'
import { commitDrawing } from './sync'

export async function loadDrawing(drawingId: string): Promise<DrawingRecord | null> {
  return idbGet<DrawingRecord>('drawings', drawingId)
}

/** 落库前统一裁剪，避免异常输入把 24 KB 上限顶穿。 */
export async function saveDrawing(
  drawingId: string,
  payload: DrawingPayload,
): Promise<DrawingRecord> {
  const parsed = parseDrawing(payload) ?? emptyDrawing()
  const record: DrawingRecord = {
    id: drawingId,
    data: trimDrawing(parsed),
    updatedAt: Date.now(),
    actorId: ME_ID,
  }
  await commitDrawing(record)
  return record
}

export async function clearDrawing(drawingId: string): Promise<DrawingRecord> {
  return saveDrawing(drawingId, emptyDrawing())
}

export interface DrawingState {
  record: DrawingRecord | null
  status: DataStatus
  persistent: boolean
}

export function useDrawing(drawingId: string): DrawingState {
  const [record, setRecord] = useState<DrawingRecord | null>(null)
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      setRecord(await loadDrawing(drawingId))
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [drawingId])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('drawings', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  return { record, status, persistent: !isMemoryMode() }
}

export function notifyDrawings(): void {
  notifyStore('drawings')
}
