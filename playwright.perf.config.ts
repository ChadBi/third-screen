import { defineConfig } from '@playwright/test'

/**
 * M1 性能冒烟独立配置：
 * - 只跑 tests/perf，不进 PR 主流程；
 * - 用生产构建 + `vite preview`，避免把开发服务器的模块数量当成真实包体；
 * - 单 worker 串行，避免并发争抢 CPU 把帧率测歪。
 */
export default defineConfig({
  testDir: './tests/perf',
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chromium',
    viewport: { width: 720, height: 1280 },
  },
  webServer: {
    command: 'pnpm build && pnpm preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
