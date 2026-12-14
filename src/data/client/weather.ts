import { useCallback, useEffect, useRef, useState } from 'react'
import {
  WEATHER_RESUME_REFRESH_MS,
  cityById,
  parseWeatherPayload,
  weatherCacheState,
} from '../../core/weather'
import type { City, WeatherPayload } from '../../core/weather'
import { logError } from '../../platform/logger'
import { getApiBaseUrl } from '../../transport/api-base'
import { idbGet, idbPut } from './idb'

/**
 * 天气数据层（D051）：只请求 Worker 代理，组件不直连供应商。
 * 有缓存先显示缓存，失败只降级本块；不重试轰炸、不阻塞其它组件。
 */
export type WeatherStatus = 'empty' | 'loading' | 'ready' | 'stale' | 'unavailable'

interface WeatherCacheRow {
  id: string
  payload: WeatherPayload
  updatedAt: number
}

export interface WeatherState {
  status: WeatherStatus
  city: City | null
  payload: WeatherPayload | null
  updatedAt: number
}

export function useWeather(cityId: string, refreshSec: number): WeatherState {
  const city = cityById(cityId)
  const [payload, setPayload] = useState<WeatherPayload | null>(null)
  const [updatedAt, setUpdatedAt] = useState(0)
  const [status, setStatus] = useState<WeatherStatus>(city ? 'loading' : 'empty')

  const active = useRef(true)
  const inFlight = useRef(false)
  const lastFetchAt = useRef(0)
  const currentCityId = useRef(city?.id ?? '')

  const request = useCallback(async (id: string) => {
    if (inFlight.current) return
    inFlight.current = true
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/api/v2/weather?city=${encodeURIComponent(id)}`,
        { headers: { accept: 'application/json' } },
      )
      if (!response.ok) throw new Error(`weather_upstream_${response.status}`)
      const data = parseWeatherPayload(await response.json())
      if (!data) throw new Error('weather_payload_invalid')

      const now = Date.now()
      lastFetchAt.current = now
      await idbPut<WeatherCacheRow>('weatherCache', { id, payload: data, updatedAt: now })
      if (!active.current || currentCityId.current !== id) return
      setPayload(data)
      setUpdatedAt(now)
      setStatus('ready')
    } catch (error) {
      if (!active.current || currentCityId.current !== id) return
      logError('weather.load_failed', error, id)
      // 有缓存显示 stale 与过期提示；没有缓存才显示不可用（WTH-03 / WTH-04）。
      setStatus((current) => (current === 'ready' || current === 'stale' ? 'stale' : 'unavailable'))
    } finally {
      inFlight.current = false
    }
  }, [])

  useEffect(() => {
    active.current = true
    currentCityId.current = city?.id ?? ''
    setPayload(null)
    setUpdatedAt(0)

    if (!city) {
      setStatus('empty')
      return () => {
        active.current = false
      }
    }

    setStatus('loading')
    void (async () => {
      const row = await idbGet<WeatherCacheRow>('weatherCache', city.id)
      if (!active.current || currentCityId.current !== city.id) return

      const cached = row ? parseWeatherPayload(row.payload) : null
      const cache = row && cached ? weatherCacheState(row.updatedAt, Date.now()) : 'expired'
      if (cached && cache !== 'expired') {
        setPayload(cached)
        setUpdatedAt(row?.updatedAt ?? cached.fetchedAt)
        setStatus(cache === 'fresh' ? 'ready' : 'stale')
      }
      if (cache === 'fresh') return
      await request(city.id)
    })()

    return () => {
      active.current = false
    }
  }, [city, request])

  // 前台按 refreshSec 刷新；页面隐藏时暂停，回到前台超过 10 分钟补一次。
  useEffect(() => {
    if (!city) return

    let timer: ReturnType<typeof setTimeout> | null = null
    const schedule = () => {
      timer = setTimeout(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          void request(city.id)
        }
        schedule()
      }, Math.max(60, refreshSec) * 1000)
    }
    schedule()

    const onVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
      if (Date.now() - lastFetchAt.current >= WEATHER_RESUME_REFRESH_MS) void request(city.id)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }

    return () => {
      if (timer !== null) clearTimeout(timer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }
  }, [city, refreshSec, request])

  return { status, city, payload, updatedAt }
}
