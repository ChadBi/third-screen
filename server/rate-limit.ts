/**
 * 进程内滑动窗口限流：单机部署不需要 Redis，重启后计数归零可接受。
 * key 由调用方拼（IP + 路由桶），窗口内超过 limit 即拒绝。
 */
export class RateLimiter {
  private windows = new Map<string, number[]>()
  private calls = 0

  take(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
    this.calls += 1
    if (this.calls % 512 === 0) this.prune(now, windowMs)

    const since = now - windowMs
    const hits = (this.windows.get(key) ?? []).filter((at) => at > since)

    if (hits.length >= limit) {
      this.windows.set(key, hits)
      return false
    }

    hits.push(now)
    this.windows.set(key, hits)
    return true
  }

  /** 清掉过期窗口，避免长期运行时 Map 无限增长。 */
  prune(now: number, windowMs: number): void {
    const since = now - windowMs
    for (const [key, hits] of this.windows) {
      const alive = hits.filter((at) => at > since)
      if (alive.length === 0) this.windows.delete(key)
      else this.windows.set(key, alive)
    }
  }

  size(): number {
    return this.windows.size
  }
}
