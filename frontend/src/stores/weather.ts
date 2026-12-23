/**
 * 天气数据 Pinia store
 * 统一管理当前城市、实况、逐小时/逐日预报、加载/错误状态、自动刷新与收藏。
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  CityInfo,
  DailyItem,
  FavoriteCity,
  HourlyItem,
  NowData,
  TrendSeries,
  WeatherNow,
  WeatherNowMap,
} from '@/types/weather'
import { getWeatherDaily, getWeatherHourly, getWeatherNow, getAllCitiesNow } from '@/api/weather'
import { searchCities as apiSearchCities } from '@/api/city'
import { USE_MOCK, request } from '@/api/http'
import { CITIES } from '@/config/cities'
import { resolveRefreshMs, fmtHour, fmtDateLabel } from '@/utils/format'
import { deriveCountyNowMap } from '@/utils/deriveCounties'

const FAVORITES_KEY = 'meteo:favorites'

function defaultCity(): CityInfo {
  const id = import.meta.env.VITE_DEFAULT_CITY_ID || '101010100'
  const name = import.meta.env.VITE_DEFAULT_CITY_NAME || '北京'
  return CITIES.find((c) => c.id === id) ?? {
    id,
    name,
    adm1: '',
    adm2: '',
    lat: 39.9,
    lon: 116.41,
  }
}

function loadFavorites(): FavoriteCity[] {
  try {
    return JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]')
  } catch {
    return []
  }
}

function saveFavorites(list: FavoriteCity[]) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(list))
}

export const useWeatherStore = defineStore('weather', () => {
  // ---- state ----
  const city = ref<CityInfo>(defaultCity())
  const nowData = ref<NowData | null>(null)
  const hourly = ref<HourlyItem[]>([])
  const daily = ref<DailyItem[]>([])
  const loading = ref(false)
  const refreshing = ref(false)
  const error = ref('')
  const favorites = ref<FavoriteCity[]>(loadFavorites())
  /** 全国城市实况总览（地图要素着色） */
  const overview = ref<WeatherNowMap>({})
  const overviewLoading = ref(false)
  const overviewError = ref('')
  /** 实际数据源（qweather / mock），由 /api/health 探测，用于页脚数据来源标注 */
  const providerName = ref<'qweather' | 'mock' | ''>('')

  let refreshTimer: number | undefined
  /** 城市详情请求序号 + 在途请求取消器：快速切换城市时丢弃过期结果并取消旧请求 */
  let citySeq = 0
  let loadAbort: AbortController | null = null

  // ---- getters ----
  /** 实况（当前城市） */
  const now = computed<WeatherNow | null>(() => nowData.value?.now ?? null)

  /**
   * 地图可视化所用的全量实况场：地级市真实观测 + 全部县级行政区派生值。
   * 县级行政区无独立观测，其值从地级市观测场高斯核插值派生（零新增上游调用），
   * 供地图点位着色与插值栅格共同使用。
   */
  const overviewWithCounties = computed<WeatherNowMap>(() => {
    const base = overview.value
    const counties = deriveCountyNowMap(base)
    return { ...base, ...counties }
  })

  /** 由逐小时数据派生的趋势序列（供图表使用） */
  const trendSeries = computed<TrendSeries>(() => {
    const items = hourly.value
    return {
      times: items.map((i) => fmtHour(i.fxTime)),
      temp: items.map((i) => i.tempC),
      humidity: items.map((i) => i.humidityPct),
      pressure: items.map((i) => i.pressureHpa),
      wind: items.map((i) => i.windSpeedKmh),
      windDir: items.map((i) => i.windDir),
      precip: items.map((i) => i.precipMm),
      text: items.map((i) => i.text),
    }
  })

  /** 未来 24 小时最高 / 最低温度 */
  const tempRange24h = computed(() => {
    if (!hourly.value.length) return { max: null, min: null }
    const temps = hourly.value.map((i) => i.tempC)
    return { max: Math.max(...temps), min: Math.min(...temps) }
  })

  /** 逐日预报的日期标签 */
  const dailyLabels = computed(() => daily.value.map((d) => fmtDateLabel(d.fxDate)))

  /** 是否已收藏当前城市 */
  const isCurrentFavorite = computed(() =>
    favorites.value.some((f) => f.id === city.value.id),
  )

  // ---- actions ----
  async function searchCities(q: string): Promise<CityInfo[]> {
    return apiSearchCities(q)
  }

  /** 加载全国城市实况总览（地图着色用，应用启动时调用一次；force 时绕过服务端缓存） */
  async function loadOverview(force = false) {
    if (overviewLoading.value) return
    overviewLoading.value = true
    overviewError.value = ''
    try {
      overview.value = await getAllCitiesNow(force)
    } catch (e) {
      overviewError.value = e instanceof Error ? e.message : '总览数据加载失败'
    } finally {
      overviewLoading.value = false
    }
  }

  /**
   * 统一实况取值：详情接口已加载且属于该城市时用真实观测，否则回退地图总览
   * （含全部县级行政区插值派生值）。地图悬浮卡片与详情面板共用此入口，
   * 保证县级行政区在两处展示的数据一致。
   */
  function nowOf(id: string): WeatherNow | null {
    const d = nowData.value
    if (d && d.cityId === id) return d.now
    return overviewWithCounties.value[id] ?? null
  }

  /** 探测后端实际数据源（供页脚正确标注「模拟数据 / 和风天气」） */
  async function loadHealth() {
    if (USE_MOCK) {
      providerName.value = 'mock'
      return
    }
    try {
      const health = await request<{ provider: string }>('/health')
      providerName.value = health.provider === 'qweather' ? 'qweather' : 'mock'
    } catch {
      providerName.value = ''
    }
  }

  /** 加载（或切换）城市：并行拉取实况、逐小时、逐日（force 时绕过服务端缓存）。
   *  用请求序号 + AbortController 处理并发竞态：切换城市时取消在途请求并丢弃过期结果，
   *  保证 nowData / hourly / daily 始终对应最新点击的城市。 */
  async function loadCity(c: CityInfo, force = false) {
    const seq = ++citySeq
    loadAbort?.abort()
    const controller = new AbortController()
    loadAbort = controller

    city.value = c
    loading.value = true
    error.value = ''
    try {
      const [nowRes, hourlyRes, dailyRes] = await Promise.all([
        getWeatherNow(c, force, controller.signal),
        getWeatherHourly(c, force, controller.signal),
        getWeatherDaily(c, force, controller.signal),
      ])
      if (seq !== citySeq) return // 已被更新的请求取代，丢弃过期结果
      nowData.value = nowRes
      hourly.value = hourlyRes
      daily.value = dailyRes
    } catch (e) {
      if (seq !== citySeq) return // 被取消或已过期，静默忽略
      error.value = e instanceof Error ? e.message : '数据加载失败'
    } finally {
      if (seq !== citySeq) return // 让位给更新的请求，不提前结束 loading
      loading.value = false
      if (loadAbort === controller) loadAbort = null
    }
  }

  /** 手动刷新：强制绕过服务端缓存，并行刷新全国总览与当前城市详情（供刷新按钮调用） */
  async function refreshAll() {
    await Promise.all([loadOverview(true), loadCity(city.value, true)])
  }

  /** 手动刷新实况（保留旧数据，标注更新中；绕过服务端缓存）。
   *  刷新期间若城市已切换，丢弃结果，避免把旧城市实况写回当前城市。 */
  async function refreshNow() {
    if (refreshing.value) return
    const c = city.value
    refreshing.value = true
    try {
      const res = await getWeatherNow(c, true)
      if (city.value.id !== c.id) return // 城市已切换，丢弃过期结果
      nowData.value = res
    } catch (e) {
      if (city.value.id !== c.id) return
      error.value = e instanceof Error ? e.message : '刷新失败'
    } finally {
      refreshing.value = false
    }
  }

  function startAutoRefresh(ms?: number) {
    stopAutoRefresh()
    const interval = resolveRefreshMs(ms ?? import.meta.env.VITE_AUTO_REFRESH_MS)
    refreshTimer = window.setInterval(() => {
      // 页面不可见时跳过，节省请求
      if (!document.hidden) refreshNow()
    }, interval)
  }

  function stopAutoRefresh() {
    if (refreshTimer !== undefined) {
      window.clearInterval(refreshTimer)
      refreshTimer = undefined
    }
  }

  function toggleFavorite(c: CityInfo) {
    const idx = favorites.value.findIndex((f) => f.id === c.id)
    if (idx >= 0) {
      favorites.value.splice(idx, 1)
    } else {
      favorites.value.push({ id: c.id, name: c.name, adm1: c.adm1, adm2: c.adm2 })
    }
    saveFavorites(favorites.value)
  }

  return {
    // state
    city,
    nowData,
    hourly,
    daily,
    loading,
    refreshing,
    error,
    favorites,
    overview,
    overviewLoading,
    overviewError,
    providerName,
    // getters
    now,
    overviewWithCounties,
    trendSeries,
    tempRange24h,
    dailyLabels,
    isCurrentFavorite,
    // actions
    searchCities,
    loadOverview,
    loadHealth,
    nowOf,
    loadCity,
    refreshAll,
    refreshNow,
    startAutoRefresh,
    stopAutoRefresh,
    toggleFavorite,
  }
})
