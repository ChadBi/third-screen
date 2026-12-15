import { defineConfig, devices } from '@playwright/test'
import { HIGH_TIER_STORAGE_STATE } from './tests/e2e/perf-tier'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  timeout: 30_000,
  // CI 产出 HTML 报告供 artifact 下载；本地保持精简输出。
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    // 统一走 Chromium 全量包：CI 的 `playwright install chromium` 会同时装
    // chrome-headless-shell，但离线/受限环境下只有全量包，用 channel 固定可复现。
    channel: 'chromium',
    // 只保留失败用例的 trace / 截图，避免每个用例都录一遍拖慢 CI。
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // CI runner 只有 4 核，会被判成低端；固定高端才好断言秒级时钟与轮播。
    storageState: HIGH_TIER_STORAGE_STATE,
  },
  webServer: [
    {
      command: 'pnpm dev --port 5173',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
    },
    {
      // 单机 Node 服务：API + WebSocket 与前端同源（Vite 通过 /api、/health 代理）。
      command: 'pnpm exec tsx server/index.ts',
      url: 'http://127.0.0.1:8788/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        CI: '1',
        PORT: '8788',
        HOST: '127.0.0.1',
        DATA_DIR: 'test-results/e2e-data',
        PUBLIC_DIR: 'dist',
        LOG_LEVEL: 'error',
        AI_MOCK: '1',
        ENVIRONMENT: 'test',
        AI_RATE_PER_MIN: '6',
        // E2E 在同一个 IP 上连续建空间，放宽按 IP 限流，避免测试互相挤占。
        CREATE_RATE_PER_MIN: '1000',
        JOIN_RATE_PER_MIN: '1000',
      },
    },
  ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
