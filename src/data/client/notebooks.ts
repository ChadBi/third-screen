import { useCallback, useEffect, useState } from 'react'
import type { NotebookDoc } from '../../core/notebook'
import { clampNotebookText } from '../../core/notebook'
import { idbGet, idbPut, isMemoryMode, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'

/**
 * 记事本只进 privateStore：不写 spaceStore、不进 Transport、不进导出（D043/D022）。
 * 另一台设备读不到是本功能的预期，不是缺陷（NTB-05）。
 */
export async function loadNotebook(id: string): Promise<NotebookDoc | null> {
  return idbGet<NotebookDoc>('privateStore', id)
}

export async function saveNotebook(doc: NotebookDoc): Promise<void> {
  await idbPut('privateStore', {
    ...doc,
    text: clampNotebookText(doc.text),
    title: doc.title.slice(0, 20),
    updatedAt: doc.updatedAt,
  })
  notifyStore('privateStore')
}

export interface NotebookState {
  doc: NotebookDoc | null
  text: string
  status: DataStatus
  persistent: boolean
  save: (text: string, title?: string) => Promise<void>
}

export function useNotebook(notebookId: string, title = ''): NotebookState {
  const [doc, setDoc] = useState<NotebookDoc | null>(null)
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      setDoc(await loadNotebook(notebookId))
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [notebookId])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('privateStore', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  const save = useCallback(
    async (text: string, nextTitle?: string) => {
      const next: NotebookDoc = {
        id: notebookId,
        title: (nextTitle ?? title).slice(0, 20),
        text: clampNotebookText(text),
        updatedAt: Date.now(),
      }
      setDoc(next)
      await saveNotebook(next)
    },
    [notebookId, title],
  )

  return { doc, text: doc?.text ?? '', status, persistent: !isMemoryMode(), save }
}
