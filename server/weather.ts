import type { IncomingMessage, ServerResponse } from 'node:http'
import { buildOpenMeteoUrl, cityById, parseOpenMeteo } from '../src/core/weather'
import type { WeatherPayload } from '../src/core/weather'
import { sendJson } from './http'

const CACHE_MS = 30 * 60_000
const TIMEOUT_MS = 6_000

interface Entry {
  expiresAt: number
  payload: WeatherPayload
}

const cache = new Map<string, Entry>()

/**
 * 天气代理：客户端只传内置城市 id，坐标与供应商细节留在服务端。
 * 进程内缓存 30 分钟；失败不伪造数值，让组件显示 stale / 空态。
 */
export async function handleWeather(
  _req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const cityId = (url.searchParams.get('city') ?? '').trim()
  const city = cityById(cityId)
  if (!city) {
    sendJson(res, 404, { error: 'city_unknown' })
    return
  }

  const now = Date.now()
  const hit = cache.get(city.id)
  if (hit && hit.expiresAt > now) {
    sendJson(res, 200, hit.payload, { 'cache-control': `public, max-age=${CACHE_MS / 1000}` })
    return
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
    sendJson(res, 504, { error: 'weather_unavailable' })
    return
  } finally {
    clearTimeout(timeout)
  }

  if (!upstream.ok) {
    sendJson(res, 502, { error: 'weather_upstream' })
    return
  }

  let raw: unknown
  try {
    raw = await upstream.json()
  } catch {
    sendJson(res, 502, { error: 'weather_upstream' })
    return
  }

  const payload = parseOpenMeteo(city, raw, now)
  if (!payload) {
    sendJson(res, 502, { error: 'weather_upstream' })
    return
  }

  cache.set(city.id, { expiresAt: now + CACHE_MS, payload })
  sendJson(res, 200, payload, { 'cache-control': `public, max-age=${CACHE_MS / 1000}` })
}
