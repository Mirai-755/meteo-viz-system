/**
 * 天气服务编排层：
 * - 数据源工厂（有 API Key → 和风天气；无 → 内置 Mock）
 * - 按接口粒度的 TTL 缓存（实况/逐小时/逐日/全国总览）
 * - 全国实况总览的并发受限批量抓取与容错（部分城市失败不影响整体）
 */
import type { AppConfig } from '../config.js'
import { isQWeatherEnabled } from '../config.js'
import { cityStore } from '../data/cityStore.js'
import type { DailyItem, HourlyItem, WeatherNow, WeatherNowMap } from '../types.js'
import { TtlCache, mapWithConcurrency } from '../utils/cache.js'
import { BizError } from '../utils/response.js'
import { mockProvider } from '../providers/mockProvider.js'
import { QWeatherProvider } from '../providers/qweatherProvider.js'
import type { WeatherProvider } from '../providers/WeatherProvider.js'

export class WeatherService {
  readonly provider: WeatherProvider
  readonly providerName: string

  private nowCache: TtlCache<WeatherNow>
  private hourlyCache: TtlCache<HourlyItem[]>
  private dailyCache: TtlCache<DailyItem[]>
  private overviewCache: TtlCache<WeatherNowMap>
  private overviewConcurrency: number

  constructor(config: AppConfig) {
    // JWT 凭据齐全才启用和风真实数据；否则降级内置 Mock（服务照常可用）
    if (isQWeatherEnabled(config.qweather)) {
      try {
        this.provider = new QWeatherProvider(config.qweather)
        this.providerName = 'qweather'
      } catch (e) {
        console.warn(`[service] 和风 JWT 数据源初始化失败，降级 Mock：${e instanceof Error ? e.message : e}`)
        this.provider = mockProvider
        this.providerName = 'mock'
      }
    } else {
      console.warn('[service] JWT 凭据未完整配置（QW_API_HOST/QW_JWT_PRIVATE_KEY_PATH/QW_JWT_KID/ISS/SUB），使用内置 Mock 数据源')
      this.provider = mockProvider
      this.providerName = 'mock'
    }
    this.nowCache = new TtlCache(config.cache.nowTtlMs)
    this.hourlyCache = new TtlCache(config.cache.hourlyTtlMs)
    this.dailyCache = new TtlCache(config.cache.dailyTtlMs)
    this.overviewCache = new TtlCache(config.cache.overviewTtlMs)
    this.overviewConcurrency = config.overview.concurrency
  }

  /** 单城市实况（带缓存；force 时绕过缓存，用于手动刷新） */
  async getNow(locationId: string, force = false): Promise<WeatherNow> {
    if (!force) {
      const cached = this.nowCache.get(locationId)
      if (cached) return cached
    }
    try {
      const value = await this.provider.getNow(locationId)
      this.nowCache.set(locationId, value)
      return value
    } catch (e) {
      throw new BizError(502, 50200, e instanceof Error ? e.message : '获取实况天气失败')
    }
  }

  /** 逐小时预报（带缓存；force 时绕过缓存） */
  async getHourly(locationId: string, force = false): Promise<HourlyItem[]> {
    if (!force) {
      const cached = this.hourlyCache.get(locationId)
      if (cached) return cached
    }
    try {
      const value = await this.provider.getHourly(locationId)
      this.hourlyCache.set(locationId, value)
      return value
    } catch (e) {
      throw new BizError(502, 50201, e instanceof Error ? e.message : '获取逐小时预报失败')
    }
  }

  /** 逐日预报（带缓存；force 时绕过缓存） */
  async getDaily(locationId: string, days: number, force = false): Promise<DailyItem[]> {
    const key = `${locationId}:${days}`
    if (!force) {
      const cached = this.dailyCache.get(key)
      if (cached) return cached
    }
    try {
      const value = await this.provider.getDaily(locationId, days)
      this.dailyCache.set(key, value)
      return value
    } catch (e) {
      throw new BizError(502, 50202, e instanceof Error ? e.message : '获取逐日预报失败')
    }
  }

  /** 单飞锁：并发请求共享同一次全量抓取，避免缓存过期瞬间的重复执行与上游放大 */
  private overviewInFlight: Promise<WeatherNowMap> | null = null

  /**
   * 全国城市实况总览（带缓存 + 单飞去重 + 并发受限 + 部分失败容错）
   * 仅覆盖地级市观测（cityStore.all）；地图渲染（点位 + 插值栅格）所需
   * 县级行政区值由前端从该观测场插值派生，后端不逐县调用上游。
   * 对已有实况缓存的城市直接复用，未命中部分并发抓取；
   * 单城市失败记录告警并跳过，不影响整体返回。
   * force 时绕过总览缓存与逐城市实况缓存，全量重抓（用于手动刷新）。
   * 抓取结果为空（全部失败）时不写入缓存，避免空结果污染 10 分钟 TTL 窗口。
   */
  async getOverview(force = false): Promise<WeatherNowMap> {
    if (!force) {
      const cached = this.overviewCache.get('all')
      if (cached) return cached
    }
    // 单飞：总览缓存过期后并发请求共享同一次抓取（force 请求也复用，避免风暴）
    if (this.overviewInFlight) return this.overviewInFlight
    this.overviewInFlight = this.fetchOverview(force)
    try {
      return await this.overviewInFlight
    } finally {
      this.overviewInFlight = null
    }
  }

  private async fetchOverview(force: boolean): Promise<WeatherNowMap> {
    const cities = cityStore.all
    const pending: string[] = []
    const map: WeatherNowMap = {}
    for (const city of cities) {
      const hit = force ? undefined : this.nowCache.get(city.id)
      if (hit) {
        map[city.id] = hit
      } else {
        pending.push(city.id)
      }
    }

    let failed = 0
    const failedIds: string[] = []
    await mapWithConcurrency(pending, this.overviewConcurrency, async (id) => {
      try {
        map[id] = await this.provider.getNow(id)
        this.nowCache.set(id, map[id])
      } catch (e) {
        failed++
        failedIds.push(id)
        console.warn(`[overview] 城市 ${id} 实况抓取失败：${e instanceof Error ? e.message : e}`)
      }
    })

    if (failed > 0) {
      console.warn(`[overview] 共 ${failed}/${pending.length} 个城市实况抓取失败：${failedIds.join(', ')}`)
    }
    // 仅在有成功结果时写入缓存：全部失败时保留旧缓存，避免空 map 被缓存 10 分钟
    if (Object.keys(map).length > 0) {
      this.overviewCache.set('all', map)
    }
    return map
  }

  /** 清理过期缓存条目（可挂定时器调用） */
  sweep(): number {
    return (
      this.nowCache.sweep() +
      this.hourlyCache.sweep() +
      this.dailyCache.sweep() +
      this.overviewCache.sweep()
    )
  }
}
