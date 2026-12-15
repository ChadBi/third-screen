import { buildOpenMeteoUrl, cityById, parseOpenMeteo } from '../../src/core/weather'
import type { WeatherPayload } from '../../src/core/weather'
import { CORS_HEADERS, json } from './http'

/**
 * 天气代理（D051）：客户端只传内置城市 id，密钥与坐标都留在服务端。
 * 成功响应在边缘缓存 30 分钟；失败不伪造数值，让组件显示 stale / 空态。
 */
const CACHE_SECONDS = 1800
const TIMEOUT_MS = 6000

function weatherResponse(payload: WeatherPayload): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${CACHE_SECONDS}`,
      ...CORS_HEADERS,
    },
  })
}

export async function handleWeather(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const cityId = (url.searchParams.get('city') ?? '').trim()
  const city = cityById(cityId)
  if (!city) return json({ error: 'city_unknown' }, 404)

  const cache = typeof caches !== 'undefined' ? caches.default : null
  const cacheKey = new Request(`https://weather-cache.internal/${city.id}`)
  if (cache) {
    try {
      const hit = await cache.match(cacheKey)
      if (hit) return hit
    } catch {
      // 本地或受限环境没有 Cache API 时直接回源
    }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)

  let upstream: Response
  try {
    upstream = await fetch(buildOpenMeteoUrl(city), {
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })
  } catch {
    return json({ error: 'weather_unavailable' }, 504)
  } finally {
    clearTimeout(timeout)
  }

  if (!upstream.ok) return json({ error: 'weather_upstream' }, 502)

  let raw: unknown
  try {
    raw = await upstream.json()
  } catch {
    return json({ error: 'weather_upstream' }, 502)
  }

  const payload = parseOpenMeteo(city, raw, Date.now())
  if (!payload) return json({ error: 'weather_upstream' }, 502)

  const response = weatherResponse(payload)
  if (cache) {
    try {
      await cache.put(cacheKey, response.clone())
    } catch {
      // 缓存失败不影响本次返回
    }
  }
  return response
}
