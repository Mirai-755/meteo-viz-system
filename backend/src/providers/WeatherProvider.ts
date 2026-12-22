/**
 * 天气数据源 Provider 统一接口
 * 新增数据源（如气象站观测、数值预报）只需实现本接口并接入
 * weatherService 的工厂即可插拔（见开发文档 §4 数据源适配器扩展点）。
 */
import type { DailyItem, HourlyItem, WeatherNow } from '../types.js'

export type ProviderName = 'qweather' | 'mock'

export interface WeatherProvider {
  readonly name: ProviderName
  /** 单城市实况 */
  getNow(locationId: string): Promise<WeatherNow>
  /** 未来 24 小时逐小时预报 */
  getHourly(locationId: string): Promise<HourlyItem[]>
  /** 逐日预报（days 天，通常 7） */
  getDaily(locationId: string, days: number): Promise<DailyItem[]>
}
