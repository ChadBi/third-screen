import { describe, expect, it } from 'vitest'
import { dataSourceById } from '../../src/core/data/sources'
import {
  CITIES,
  WEATHER_LOW_REFRESH_SEC,
  WEATHER_STALE_MS,
  WEATHER_TTL_MS,
  buildOpenMeteoUrl,
  cityById,
  formatTemperature,
  formatTemperatureRange,
  parseOpenMeteo,
  parseWeatherPayload,
  weatherCacheState,
  weatherCondition,
  weatherUpdatedLabel,
  weatherView,
} from '../../src/core/weather'
import type { WeatherConfig } from '../../src/core/weather'
import { weatherManifest } from '../../src/widgets/weather/manifest'

const BEIJING = cityById('beijing')
const CONFIG = weatherManifest.props.parse({}) as WeatherConfig

const RAW = {
  current: {
    temperature_2m: 12.4,
    relative_humidity_2m: 48,
    wind_speed_10m: 9.2,
    weather_code: 2,
    time: '2026-12-15T10:30',
  },
  daily: {
    time: ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'],
    weather_code: [2, 61, 0, 71],
    temperature_2m_max: [15.2, 13.8, 16.1, 4.2],
    temperature_2m_min: [4.1, 3.2, 2.0, -3.4],
  },
}

describe('weather 配置与注册', () => {
  it('默认值与 spec 一致', () => {
    expect(CONFIG).toMatchObject({
      cityId: '',
      days: '3',
      showForecast: true,
      showHumidity: true,
      showWind: false,
      showUpdated: false,
      refreshSec: 1800,
    })
  })

  it('cityId 只接受内置 id 形态或空字符串', () => {
    expect(weatherManifest.props.safeParse({ cityId: 'beijing' }).success).toBe(true)
    expect(weatherManifest.props.safeParse({ cityId: '' }).success).toBe(true)
    expect(weatherManifest.props.safeParse({ cityId: 'Beijing' }).success).toBe(false)
    expect(weatherManifest.props.safeParse({ cityId: 'bei jing' }).success).toBe(false)
  })

  it('刷新间隔限制在 300–3600 秒', () => {
    expect(weatherManifest.props.safeParse({ refreshSec: 299 }).success).toBe(false)
    expect(weatherManifest.props.safeParse({ refreshSec: 3601 }).success).toBe(false)
    expect(weatherManifest.props.safeParse({ refreshSec: 300 }).success).toBe(true)
    expect(weatherManifest.props.safeParse({ refreshSec: 3600 }).success).toBe(true)
  })

  it('未知字段与超长空态被拒绝；数据源为 public/network', () => {
    expect(weatherManifest.props.safeParse({ html: '<b>' }).success).toBe(false)
    expect(weatherManifest.props.safeParse({ emptyText: 'x'.repeat(25) }).success).toBe(false)
    expect(weatherManifest.data).toEqual(['weather'])
    expect(dataSourceById('weather')).toMatchObject({ privacy: 'public', requires: ['network'] })
  })

  it('内置城市表 id 唯一且坐标有效', () => {
    const ids = CITIES.map((city) => city.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(CITIES.length).toBeGreaterThanOrEqual(30)
    expect(CITIES.every((city) => city.lat >= -90 && city.lat <= 90)).toBe(true)
    expect(CITIES.every((city) => city.lon >= -180 && city.lon <= 180)).toBe(true)
    expect(cityById('nope')).toBeNull()
  })
})

describe('weather 代理与解析', () => {
  it('WTH-02：未知城市不发请求（id 查不到）', () => {
    expect(cityById('beijing')?.name).toBe('北京')
    expect(cityById('')).toBeNull()
  })

  it('Open-Meteo 请求只带坐标与固定参数', () => {
    const url = buildOpenMeteoUrl(BEIJING!)
    expect(url.startsWith('https://api.open-meteo.com/v1/forecast?')).toBe(true)
    expect(url).toContain('latitude=39.9042')
    expect(url).toContain('forecast_days=3')
    expect(url).toContain('timezone=auto')
    expect(url).not.toContain('key=')
  })

  it('供应商响应转换为最多 3 天契约', () => {
    const payload = parseOpenMeteo(BEIJING!, RAW, 1_000)
    expect(payload?.city).toEqual({ id: 'beijing', name: '北京' })
    expect(payload?.now.tempC).toBe(12.4)
    expect(payload?.days).toHaveLength(3)
    expect(payload?.days[0]?.date).toBe('2026-12-15')
    expect(parseWeatherPayload(payload)).not.toBeNull()
  })

  it('缺列或污染结构时返回 null，不编造数值', () => {
    expect(parseOpenMeteo(BEIJING!, { current: RAW.current }, 1_000)).toBeNull()
    expect(
      parseOpenMeteo(
        BEIJING!,
        { ...RAW, daily: { ...RAW.daily, time: [] } },
        1_000,
      ),
    ).toBeNull()
    expect(parseWeatherPayload({ city: { id: 'x', name: 'X' } })).toBeNull()
  })
})

describe('weather 缓存与降级', () => {
  it('WTH-03 / WTH-04：30 分钟内新鲜，6 小时内 stale，之后过期', () => {
    const now = 10 * 60 * 60_000
    expect(weatherCacheState(now - WEATHER_TTL_MS + 1, now)).toBe('fresh')
    expect(weatherCacheState(now - 5 * 60 * 60_000, now)).toBe('stale')
    expect(weatherCacheState(now - WEATHER_STALE_MS - 1, now)).toBe('expired')
  })

  it('WTH-07：低配只保留当前温度并降到 3600 秒', () => {
    expect(weatherView(CONFIG, 'low')).toEqual({
      dayCount: 1,
      showForecast: false,
      showHumidity: false,
      showWind: false,
      showUpdated: false,
      refreshSec: WEATHER_LOW_REFRESH_SEC,
    })
  })

  it('WTH-06：days=1 时不保留预报占位', () => {
    const view = weatherView({ ...CONFIG, days: '1' }, 'high')
    expect(view.dayCount).toBe(1)
    expect(view.showForecast).toBe(false)
  })

  it('高配按配置生效并收敛刷新间隔', () => {
    const view = weatherView({ ...CONFIG, showWind: true, refreshSec: 120 }, 'high')
    expect(view.showWind).toBe(true)
    expect(view.refreshSec).toBe(300)
    expect(weatherView({ ...CONFIG, refreshSec: 9999 }, 'high').refreshSec).toBe(3600)
  })
})

describe('weather 文案与边界值', () => {
  it('WTH-05：极端温度排版不溢出，单位正确', () => {
    expect(formatTemperature(-20)).toBe('-20°')
    expect(formatTemperature(45)).toBe('45°')
    expect(formatTemperature(null)).toBe('--°')
    expect(formatTemperatureRange(-20, 45)).toBe('-20° / 45°')
  })

  it('WMO code 映射为线性图标分类', () => {
    expect(weatherCondition(0)).toEqual({ label: '晴', icon: 'sun' })
    expect(weatherCondition(3).label).toBe('阴')
    expect(weatherCondition(45).icon).toBe('fog')
    expect(weatherCondition(61).icon).toBe('rain')
    expect(weatherCondition(71).icon).toBe('snow')
    expect(weatherCondition(95).icon).toBe('storm')
  })

  it('更新时间文案', () => {
    const now = 10 * 60 * 60_000
    expect(weatherUpdatedLabel(now - 10_000, now)).toBe('刚刚更新')
    expect(weatherUpdatedLabel(now - 5 * 60_000, now)).toBe('5 分钟前更新')
    expect(weatherUpdatedLabel(now - 2 * 60 * 60_000, now)).toBe('2 小时前更新')
  })
})
