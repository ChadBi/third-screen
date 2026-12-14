/**
 * 懒加载 chunk 失败（断网、发布后旧 chunk 被清理）时自动重试一次。
 * 只重试网络/加载类失败；组件自身抛错不在这里吞掉，交给 ErrorBoundary。
 */
export async function importWithRetry<T>(
  loader: () => Promise<T>,
  retries = 1,
  delayMs = 300,
): Promise<T> {
  try {
    return await loader()
  } catch (error) {
    if (retries <= 0) throw error
    await new Promise((resolve) => setTimeout(resolve, delayMs))
    return importWithRetry(loader, retries - 1, delayMs)
  }
}
