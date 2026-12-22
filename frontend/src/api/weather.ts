/**
 * 天气数据服务：实况 / 逐小时 / 逐日
 */
import type {
  CityInfo,
  DailyData,
  DailyItem,
  HourlyData,
  HourlyItem,
  NowData,
  WeatherNow,
  WeatherNowMap,
} from '@/types/weather'
import { request, withFallback } from './http'
import { mockApi } from './mock'

/** 实况天气（force 时绕过服务端缓存，供手动刷新） */
export async function getWeatherNow(city: CityInfo, force = false): Promise<NowData> {
  const data = await withFallback(
    () => request<NowData>('/weather/now', { location: city.id, force: force ? 1 : undefined }),
    async () => {
      const now = await mockApi.getNow(city.id)
      return { cityId: city.id, cityName: city.name, now } as NowData
    },
  )
  return data
}

/** 全国城市实况总览（供地图要素着色；force 时绕过服务端缓存） */
export async function getAllCitiesNow(force = false): Promise<WeatherNowMap> {
  return withFallback(
    () => request<WeatherNowMap>('/weather/overview', { force: force ? 1 : undefined }),
    () => mockApi.getAllNow(),
  )
}

/** 逐小时预报（未来 24 小时；force 时绕过服务端缓存） */
export async function getWeatherHourly(city: CityInfo, force = false): Promise<HourlyItem[]> {
  return withFallback(
    async () =>
      (await request<HourlyData>('/weather/hourly', { location: city.id, force: force ? 1 : undefined }))
        .items,
    () => mockApi.getHourly(city.id),
  )
}

/** 逐日预报（默认 7 天；force 时绕过服务端缓存） */
export async function getWeatherDaily(city: CityInfo, force = false): Promise<DailyItem[]> {
  return withFallback(
    async () =>
      (
        await request<DailyData>('/weather/daily', {
          location: city.id,
          days: 7,
          force: force ? 1 : undefined,
        })
      ).items,
    () => mockApi.getDaily(city.id),
  )
}

/** 单条实况（供手动刷新使用，保持类型一致性） */
export type { WeatherNow }
