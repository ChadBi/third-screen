import type { BrowserContextOptions } from '@playwright/test'

/**
 * E2E 统一把性能档位钉在高端。
 *
 * `resolvePerfTier` 把「CPU ≤ 4 核」判为低端，而 GitHub Actions 的 ubuntu-latest
 * 正好是 4 核：不钉档位时 CI 会关掉秒级时钟、轮播与待办窗口化，组件用例的预期
 * 全部落空（本机开发机核多，所以本地看不出来）。低端降级本身由
 * `m1-low-tier.spec.ts` 的 `forceLowPower` 显式覆盖，不靠 runner 的硬件。
 */
export const HIGH_TIER_STORAGE_STATE: NonNullable<BrowserContextOptions['storageState']> = {
  cookies: [],
  origins: [
    {
      origin: 'http://localhost:5173',
      localStorage: [{ name: 'third-screen:perf-tier:v1', value: 'high' }],
    },
  ],
}
