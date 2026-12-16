import { useEffect, useMemo, useState } from 'react'
import { useDocStore } from '../../stores/docStore'
import { useEditorStore } from '../../stores/editorStore'
import { useSpaceStore } from '../../stores/spaceStore'

const DESKTOP_QUERY = '(min-width: 1024px)'

/** ≥1024 判定：组件配置要在桌面上变成抽屉，画布保持可见（走查 P1-7）。 */
export function useDesktopLayout(): boolean {
  const [desktop, setDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches,
  )

  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY)
    const update = () => setDesktop(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  return desktop
}

/** 进入画布/组件页：确保有文档并把编辑器基准对齐到最新文档。 */
export function useScreenDraft(): {
  docReady: boolean
  draft: ReturnType<typeof useEditorStore.getState>['draft']
  ensureDoc: () => boolean
} {
  const doc = useDocStore((state) => state.doc)
  const ensureDoc = useDocStore((state) => state.ensureDoc)
  const begin = useEditorStore((state) => state.begin)
  const draft = useEditorStore((state) => state.draft)

  useEffect(() => {
    if (doc) begin(doc)
  }, [doc, begin])

  return { docReady: Boolean(doc), draft, ensureDoc }
}

/** 草稿是否与已应用的版本不同；用于顶部「应用/已保存」与返回拦截。 */
export function useDraftDirty(): boolean {
  const draft = useEditorStore((state) => state.draft)
  const base = useEditorStore((state) => state.base)
  return useMemo(
    () => Boolean(draft && base && JSON.stringify(draft) !== JSON.stringify(base)),
    [draft, base],
  )
}

/** 把草稿写入文档并推给屏端；成功后基准随之更新。 */
export function useApplyDraft(): () => boolean {
  const applyDoc = useDocStore((state) => state.applyDoc)
  const begin = useEditorStore((state) => state.begin)
  return () => {
    const draft = useEditorStore.getState().draft
    if (!draft) return false
    if (!applyDoc(draft)) return false
    begin(draft)
    return true
  }
}

/** 空间列表/详情共用的在线描述：状态色只出现在 6px 圆点，文字必须写出来。 */
export function useConnectionSummary(): {
  online: boolean
  label: string
  transportLabel: string
} {
  const status = useSpaceStore((state) => state.status)
  const transportKind = useSpaceStore((state) => state.transportKind)
  const label =
    status === 'online'
      ? '在线'
      : status === 'connecting'
        ? '连接中'
        : status === 'degraded'
          ? '连接不稳定'
          : '离线'
  const transportLabel =
    transportKind === 'p2p' ? '局域网直连' : transportKind === 'cloud' ? '云端' : '单机'
  return { online: status === 'online', label, transportLabel }
}
