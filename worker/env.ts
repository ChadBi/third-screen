/** Worker 与 Durable Object 共享的绑定与环境变量。 */
export interface Env {
  ROOM: DurableObjectNamespace
  REGISTRY: DurableObjectNamespace

  /** 模型密钥只允许来自 secret 或本地 .dev.vars，绝不进入前端。 */
  AI_API_KEY?: string
  AI_BASE_URL?: string
  AI_MODEL?: string
  /** 仅非生产环境可用：'1' 时返回固定 spec，不请求模型。 */
  AI_MOCK?: string
  ENVIRONMENT?: string
  AI_RATE_PER_MIN?: string
  AI_RATE_PER_DAY?: string
}
