/**
 * E2E 需要一个不在安静时段、且不早于服务端种子事件的时间。
 * Playwright 的 clock 会作用于整个 context，因此直接取“下一个中午”。
 */
export function nextDaytime(): Date {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 1)
  return date
}
