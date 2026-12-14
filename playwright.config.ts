import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:5173',
    // 统一走 Chromium 全量包：CI 的 `playwright install chromium` 会同时装
    // chrome-headless-shell，但离线/受限环境下只有全量包，用 channel 固定可复现。
    channel: 'chromium',
  },
  webServer: [
    {
      command: 'pnpm dev --port 5173',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
    },
    {
      command:
        'pnpm exec wrangler dev --port 8787 --ip 127.0.0.1 --var AI_MOCK:1 --var ENVIRONMENT:test --var AI_RATE_PER_MIN:6',
      url: 'http://127.0.0.1:8787/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        CI: '1',
        WRANGLER_SEND_METRICS: 'false',
      },
    },
  ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
