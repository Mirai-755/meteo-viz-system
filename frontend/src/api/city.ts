/**
 * 城市搜索服务
 */
import type { CityInfo } from '@/types/weather'
import { request, withFallback } from './http'
import { mockApi } from './mock'

/** 城市搜索：按关键字返回候选城市列表 */
export function searchCities(q: string): Promise<CityInfo[]> {
  return withFallback(
    () => request<CityInfo[]>('/city/search', { q }),
    () => mockApi.searchCities(q),
  )
}
