import { startApp } from './app'
import { loadConfig } from './config'

const config = loadConfig()
const app = await startApp(config)

console.log(`第三块屏服务端已启动：http://127.0.0.1:${app.port}`)
console.log(
  config.ai.mock
    ? 'AI: mock 模式（AI_MOCK=1，不请求真实模型）'
    : config.ai.baseUrl && config.ai.model && config.ai.apiKey
      ? `AI: ${config.ai.model} @ ${config.ai.baseUrl}`
      : 'AI: 未配置（AI_BASE_URL / AI_MODEL / AI_API_KEY）',
)

let closing = false
async function shutdown(signal: string): Promise<void> {
  if (closing) return
  closing = true
  console.log(`收到 ${signal}，正在关闭…`)
  await app.close()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
