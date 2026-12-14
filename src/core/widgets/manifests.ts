import { agendaManifest } from '../../widgets/agenda/manifest'
import { albumManifest } from '../../widgets/album/manifest'
import { boardManifest } from '../../widgets/board/manifest'
import { calendarManifest } from '../../widgets/calendar/manifest'
import { chatWallManifest } from '../../widgets/chat-wall/manifest'
import { clockManifest } from '../../widgets/clock/manifest'
import { countdownManifest } from '../../widgets/countdown/manifest'
import { dailyQuoteManifest } from '../../widgets/daily-quote/manifest'
import { drawingManifest } from '../../widgets/drawing/manifest'
import { imageManifest } from '../../widgets/image/manifest'
import { listManifest } from '../../widgets/list/manifest'
import { metricManifest } from '../../widgets/metric/manifest'
import { noteManifest } from '../../widgets/note/manifest'
import { notebookManifest } from '../../widgets/notebook/manifest'
import { photoWallManifest } from '../../widgets/photo-wall/manifest'
import { presenceManifest } from '../../widgets/presence/manifest'
import { qrManifest } from '../../widgets/qr/manifest'
import { timerManifest } from '../../widgets/timer/manifest'
import { todoManifest } from '../../widgets/todo/manifest'
import { voiceNoteManifest } from '../../widgets/voice-note/manifest'
import { voteManifest } from '../../widgets/vote/manifest'
import { weatherManifest } from '../../widgets/weather/manifest'
import type { WidgetManifest } from './manifest'

/**
 * manifest 注册表：纯 TS，Worker 与前端共用，禁止 import React。
 * 新增组件只在这里加一行（或由 manifest 自身被聚合），
 * 校验、AI catalog、布局成本与渲染分发都从这里推导。
 */
export const WIDGET_MANIFESTS: WidgetManifest[] = [
  clockManifest,
  albumManifest,
  boardManifest,
  todoManifest,
  calendarManifest,
  notebookManifest,
  countdownManifest,
  presenceManifest,
  noteManifest,
  listManifest,
  imageManifest,
  metricManifest,
  voteManifest,
  qrManifest,
  agendaManifest,
  weatherManifest,
  timerManifest,
  dailyQuoteManifest,
  chatWallManifest,
  drawingManifest,
  voiceNoteManifest,
  photoWallManifest,
]

const byId = new Map(WIDGET_MANIFESTS.map((manifest) => [manifest.id, manifest]))

export function manifestById(id: string): WidgetManifest | null {
  return byId.get(id) ?? null
}

export function hasWidget(id: string): boolean {
  return byId.has(id)
}

/** AI 可用组件：deprecated 仍可渲染，但不再推荐给模型。 */
export function aiWidgetManifests(): WidgetManifest[] {
  return WIDGET_MANIFESTS.filter((manifest) => manifest.status !== 'deprecated')
}

const aiIds = new Set(aiWidgetManifests().map((manifest) => manifest.id))

export function isAiWidget(id: string): boolean {
  return aiIds.has(id)
}

export function widgetIds(): string[] {
  return WIDGET_MANIFESTS.map((manifest) => manifest.id)
}
