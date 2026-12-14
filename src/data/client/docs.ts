/**
 * 屏幕文档的跨端投影层：同步引擎把 doc 域的 op 落到 `docs`，
 * 控制端与屏端通过 subscribeStore 收到变更后各自刷新内存文档（D066）。
 */
import type { ScreenDoc } from '../../core/spec/types'
import { idbGet, idbPut, notifyStore, subscribeStore } from './idb'

export interface DocRecord {
  /** 与空间 id 一致：一个空间只维护一份共享文档。 */
  id: string
  doc: unknown
  updatedAt: number
}

export async function loadDocRecord(spaceId: string): Promise<DocRecord | null> {
  return idbGet<DocRecord>('docs', spaceId)
}

export async function writeDocRecord(spaceId: string, doc: ScreenDoc, updatedAt: number): Promise<void> {
  await idbPut<DocRecord>('docs', { id: spaceId, doc, updatedAt })
  notifyStore('docs')
}

export function subscribeDocRecords(listener: () => void): () => void {
  return subscribeStore('docs', listener)
}
