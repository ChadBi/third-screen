import { z } from 'zod'
import type { PerfTier } from './spec/types'

/**
 * 天气领域模型（D051）：只使用内置城市 id，经 Worker 代理 Open-Meteo；
 * 组件层不接触坐标与供应商响应，纯函数供屏端、Worker 与单测共用。
 */
export interface City {
  id: string
  name: string
  lat: number
  lon: number
}

/** 内置城市表：省会和主要城市，随应用打包，不联网搜索、不申请定位。 */
export const CITIES: City[] = [
  { id: 'beijing', name: '北京', lat: 39.9042, lon: 116.4074 },
  { id: 'shanghai', name: '上海', lat: 31.2304, lon: 121.4737 },
  { id: 'guangzhou', name: '广州', lat: 23.1291, lon: 113.2644 },
  { id: 'shenzhen', name: '深圳', lat: 22.5431, lon: 114.0579 },
  { id: 'hangzhou', name: '杭州', lat: 30.2741, lon: 120.1551 },
  { id: 'nanjing', name: '南京', lat: 32.0603, lon: 118.7969 },
  { id: 'suzhou', name: '苏州', lat: 31.2989, lon: 120.5853 },
  { id: 'wuhan', name: '武汉', lat: 30.5928, lon: 114.3055 },
  { id: 'chengdu', name: '成都', lat: 30.5728, lon: 104.0668 },
  { id: 'chongqing', name: '重庆', lat: 29.563, lon: 106.5516 },
  { id: 'xian', name: '西安', lat: 34.3416, lon: 108.9398 },
  { id: 'tianjin', name: '天津', lat: 39.3434, lon: 117.3616 },
  { id: 'changsha', name: '长沙', lat: 28.2282, lon: 112.9388 },
  { id: 'zhengzhou', name: '郑州', lat: 34.7466, lon: 113.6254 },
  { id: 'jinan', name: '济南', lat: 36.6512, lon: 117.1201 },
  { id: 'qingdao', name: '青岛', lat: 36.0671, lon: 120.3826 },
  { id: 'shenyang', name: '沈阳', lat: 41.8057, lon: 123.4315 },
  { id: 'dalian', name: '大连', lat: 38.914, lon: 121.6147 },
  { id: 'harbin', name: '哈尔滨', lat: 45.8038, lon: 126.5349 },
  { id: 'changchun', name: '长春', lat: 43.8171, lon: 125.3235 },
  { id: 'shijiazhuang', name: '石家庄', lat: 38.0428, lon: 114.5149 },
  { id: 'taiyuan', name: '太原', lat: 37.8706, lon: 112.5489 },
  { id: 'hefei', name: '合肥', lat: 31.8206, lon: 117.2272 },
  { id: 'nanchang', name: '南昌', lat: 28.682, lon: 115.8579 },
  { id: 'fuzhou', name: '福州', lat: 26.0745, lon: 119.2965 },
  { id: 'xiamen', name: '厦门', lat: 24.4798, lon: 118.0894 },
  { id: 'nanning', name: '南宁', lat: 22.817, lon: 108.3665 },
  { id: 'haikou', name: '海口', lat: 20.044, lon: 110.1999 },
  { id: 'guiyang', name: '贵阳', lat: 26.647, lon: 106.6302 },
  { id: 'kunming', name: '昆明', lat: 25.0389, lon: 102.7183 },
  { id: 'lanzhou', name: '兰州', lat: 36.0611, lon: 103.8343 },
  { id: 'xining', name: '西宁', lat: 36.6171, lon: 101.7782 },
  { id: 'yinchuan', name: '银川', lat: 38.4872, lon: 106.2309 },
  { id: 'urumqi', name: '乌鲁木齐', lat: 43.8256, lon: 87.6168 },
  { id: 'lhasa', name: '拉萨', lat: 29.652, lon: 91.1721 },
  { id: 'hohhot', name: '呼和浩特', lat: 40.8424, lon: 111.749 },
  { id: 'ningbo', name: '宁波', lat: 29.8683, lon: 121.544 },
  { id: 'wuxi', name: '无锡', lat: 31.4912, lon: 120.3119 },
  { id: 'wenzhou', name: '温州', lat: 27.9938, lon: 120.6994 },
  { id: 'foshan', name: '佛山', lat: 23.0215, lon: 113.1214 },
  { id: 'dongguan', name: '东莞', lat: 23.0207, lon: 113.7518 },
  { id: 'zhuhai', name: '珠海', lat: 22.2707, lon: 113.5767 },
  { id: 'sanya', name: '三亚', lat: 18.2528, lon: 109.5119 },
  { id: 'luoyang', name: '洛阳', lat: 34.6197, lon: 112.454 },
  { id: 'tangshan', name: '唐山', lat: 39.6305, lon: 118.1802 },
  { id: 'baotou', name: '包头', lat: 40.6574, lon: 109.8403 },
  { id: 'yantai', name: '烟台', lat: 37.4638, lon: 121.4479 },
  { id: 'weifang', name: '潍坊', lat: 36.7069, lon: 119.1618 },
  { id: 'quanzhou', name: '泉州', lat: 24.8741, lon: 118.6757 },
  { id: 'guilin', name: '桂林', lat: 25.2736, lon: 110.29 },
]

export function cityById(id: string): City | null {
  return CITIES.find((city) => city.id === id) ?? null
}

export interface WeatherNow {
  tempC: number
  humidity: number
  windKph: number
  code: number
  at: number
}

export interface WeatherDay {
  /** YYYY-MM-DD，供应商本地日期 */
  date: string
  code: number
  minC: number
  maxC: number
}

export interface WeatherPayload {
  city: { id: string; name: string }
  now: WeatherNow
  days: WeatherDay[]
  fetchedAt: number
}

export const WEATHER_TTL_MS = 30 * 60_000
/** 超过 6 小时的缓存不再冒充“当前”，直接显示不可用（WTH-04）。 */
export const WEATHER_STALE_MS = 6 * 60 * 60_000
export const WEATHER_MIN_REFRESH_SEC = 300
export const WEATHER_MAX_REFRESH_SEC = 3600
export const WEATHER_LOW_REFRESH_SEC = 3600
export const WEATHER_RESUME_REFRESH_MS = 10 * 60_000

/** Open-Meteo 只需经纬度；所有参数在这里收口，Worker 不拼业务字符串。 */
export function buildOpenMeteoUrl(city: City): string {
  const params = new URLSearchParams({
    latitude: String(city.lat),
    longitude: String(city.lon),
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
    forecast_days: '3',
  })
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`
}

const openMeteoSchema = z.object({
  current: z.object({
    temperature_2m: z.number(),
    relative_humidity_2m: z.number(),
    wind_speed_10m: z.number(),
    weather_code: z.number(),
    time: z.string(),
  }),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number()),
    temperature_2m_max: z.array(z.number()),
    temperature_2m_min: z.array(z.number()),
  }),
})

/** 供应商响应 → 组件契约；任何缺列都按失败处理，不编造数值。 */
export function parseOpenMeteo(city: City, input: unknown, fetchedAt: number): WeatherPayload | null {
  const parsed = openMeteoSchema.safeParse(input)
  if (!parsed.success) return null

  const { current, daily } = parsed.data
  const days: WeatherDay[] = []
  for (let index = 0; index < daily.time.length && days.length < 3; index += 1) {
    const date = daily.time[index]
    const code = daily.weather_code[index]
    const minC = daily.temperature_2m_min[index]
    const maxC = daily.temperature_2m_max[index]
    if (!date || code === undefined || minC === undefined || maxC === undefined) continue
    days.push({ date, code, minC, maxC })
  }
  if (days.length === 0) return null

  const at = Date.parse(current.time)
  return {
    city: { id: city.id, name: city.name },
    now: {
      tempC: current.temperature_2m,
      humidity: current.relative_humidity_2m,
      windKph: current.wind_speed_10m,
      code: current.weather_code,
      at: Number.isFinite(at) ? at : fetchedAt,
    },
    days,
    fetchedAt,
  }
}

const weatherPayloadSchema = z
  .object({
    city: z.object({ id: z.string().min(1), name: z.string().min(1) }),
    now: z.object({
      tempC: z.number().finite(),
      humidity: z.number().finite(),
      windKph: z.number().finite(),
      code: z.number().int(),
      at: z.number().int().min(0),
    }),
    days: z
      .array(
        z.object({
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          code: z.number().int(),
          minC: z.number().finite(),
          maxC: z.number().finite(),
        }),
      )
      .min(1)
      .max(3),
    fetchedAt: z.number().int().min(0),
  })
  .strict()

/** 缓存与 Worker 响应共用同一份运行时校验，避免旧结构污染组件。 */
export function parseWeatherPayload(input: unknown): WeatherPayload | null {
  const parsed = weatherPayloadSchema.safeParse(input)
  return parsed.success ? parsed.data : null
}

export type WeatherCacheState = 'fresh' | 'stale' | 'expired'

export function weatherCacheState(updatedAt: number, now: number): WeatherCacheState {
  const age = Math.max(0, now - updatedAt)
  if (age < WEATHER_TTL_MS) return 'fresh'
  if (age < WEATHER_STALE_MS) return 'stale'
  return 'expired'
}

export type WeatherIcon = 'sun' | 'cloud' | 'rain' | 'snow' | 'storm' | 'fog'

export interface WeatherCondition {
  label: string
  icon: WeatherIcon
}

/** WMO weather code → 一句话文案 + 线性图标分类；不出现 emoji 或彩色插画。 */
export function weatherCondition(code: number): WeatherCondition {
  if (code === 0) return { label: '晴', icon: 'sun' }
  if (code === 1) return { label: '大致晴', icon: 'sun' }
  if (code === 2) return { label: '多云', icon: 'cloud' }
  if (code === 3) return { label: '阴', icon: 'cloud' }
  if (code === 45 || code === 48) return { label: '有雾', icon: 'fog' }
  if (code >= 51 && code <= 57) return { label: '毛毛雨', icon: 'rain' }
  if (code >= 61 && code <= 67) return { label: '下雨', icon: 'rain' }
  if (code >= 71 && code <= 77) return { label: '下雪', icon: 'snow' }
  if (code >= 80 && code <= 82) return { label: '阵雨', icon: 'rain' }
  if (code === 85 || code === 86) return { label: '阵雪', icon: 'snow' }
  if (code >= 95) return { label: '雷雨', icon: 'storm' }
  return { label: '未知', icon: 'cloud' }
}

export interface WeatherConfig {
  cityId: string
  days: '1' | '3'
  showForecast: boolean
  showHumidity: boolean
  showWind: boolean
  showUpdated: boolean
  refreshSec: number
  emptyText: string
}

export interface WeatherView {
  dayCount: 1 | 3
  showForecast: boolean
  showHumidity: boolean
  showWind: boolean
  showUpdated: boolean
  refreshSec: number
}

/** 低配只保留当前温度与一句天气，刷新降到 3600 秒（WTH-07）。 */
export function weatherView(config: WeatherConfig, perfTier: PerfTier): WeatherView {
  const low = perfTier === 'low'
  const configDays = config.days === '3' ? 3 : 1
  const dayCount: 1 | 3 = low || !config.showForecast ? 1 : configDays
  return {
    dayCount,
    showForecast: !low && config.showForecast && dayCount > 1,
    showHumidity: !low && config.showHumidity,
    showWind: !low && config.showWind,
    showUpdated: !low && config.showUpdated,
    refreshSec: low
      ? WEATHER_LOW_REFRESH_SEC
      : Math.min(WEATHER_MAX_REFRESH_SEC, Math.max(WEATHER_MIN_REFRESH_SEC, Math.round(config.refreshSec))),
  }
}

export function formatTemperature(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--°'
  return `${Math.round(value)}°`
}

export function formatTemperatureRange(minC: number, maxC: number): string {
  return `${Math.round(minC)}° / ${Math.round(maxC)}°`
}

export function weatherUpdatedLabel(updatedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - updatedAt) / 60_000))
  if (minutes < 1) return '刚刚更新'
  if (minutes < 60) return `${minutes} 分钟前更新`
  const hours = Math.floor(minutes / 60)
  return `${hours} 小时前更新`
}
