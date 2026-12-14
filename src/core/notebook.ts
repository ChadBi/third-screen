/** 记事本：正文单一字符串存储，页码由字符偏移推导，不做 DOM 测量。 */
export interface NotebookDoc {
  id: string
  title: string
  text: string
  updatedAt: number
}

export const NOTEBOOK_PAGE_MIN = 200
export const NOTEBOOK_PAGE_MAX = 2000
export const NOTEBOOK_TEXT_MAX = 20_000
export const NOTEBOOK_AUTOSAVE_MS = 500

export function clampPageSize(pageSize: number): number {
  if (!Number.isFinite(pageSize)) return 600
  return Math.min(NOTEBOOK_PAGE_MAX, Math.max(NOTEBOOK_PAGE_MIN, Math.round(pageSize)))
}

export function clampNotebookText(text: string): string {
  return text.slice(0, NOTEBOOK_TEXT_MAX)
}

/** 纯字符切分：同文本 + 同 pageSize 永远得到同样的页（NTB-03）。 */
export function paginateText(text: string, pageSize: number): string[] {
  const size = clampPageSize(pageSize)
  const value = clampNotebookText(text)
  if (!value) return []

  const pages: string[] = []
  for (let offset = 0; offset < value.length; offset += size) {
    pages.push(value.slice(offset, offset + size))
  }
  return pages
}

export function pageCount(text: string, pageSize: number): number {
  return paginateText(text, pageSize).length
}

export function clampPage(index: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(total - 1, Math.max(0, Math.round(index)))
}

export function notebookPage(text: string, pageSize: number, index: number): string {
  const pages = paginateText(text, pageSize)
  return pages[clampPage(index, pages.length)] ?? ''
}

export function notebookIndicator(index: number, total: number): string {
  if (total <= 0) return ''
  return `第 ${clampPage(index, total) + 1} / ${total} 页`
}
