/**
 * 内置 Mock 数据
 * 后端接口不可用或 VITE_USE_MOCK=true 时，前端自动降级到本地模拟数据，
 * 保证无后端也能完整跑通与演示（见开发文档 §14.1 R1 风险预案）。
 *
 * 数据按「城市 + 当前日期」生成，同一城市同一天内数值稳定，
 * 温度日变化遵循正弦曲线（凌晨最低、午后最高），湿度与温度负相关。
 */

import type {
  CityInfo,
  DailyItem,
  HourlyItem,
  WeatherNow,
} from '@/types/weather'

/** 内置城市库（LocationID 与经纬度为和风天气真实编码） */
export const MOCK_CITIES: CityInfo[] = [
  { id: '101010100', name: '北京', adm1: '北京市', adm2: '北京', lat: 39.9, lon: 116.41 },
  { id: '101020100', name: '上海', adm1: '上海市', adm2: '上海', lat: 31.23, lon: 121.47 },
  { id: '101280101', name: '广州', adm1: '广东省', adm2: '广州', lat: 23.13, lon: 113.26 },
  { id: '101280601', name: '深圳', adm1: '广东省', adm2: '深圳', lat: 22.55, lon: 114.06 },
  { id: '101210101', name: '杭州', adm1: '浙江省', adm2: '杭州', lat: 30.27, lon: 120.16 },
  { id: '101270101', name: '成都', adm1: '四川省', adm2: '成都', lat: 30.57, lon: 104.07 },
  { id: '101200101', name: '武汉', adm1: '湖北省', adm2: '武汉', lat: 30.58, lon: 114.3 },
  { id: '101110101', name: '西安', adm1: '陕西省', adm2: '西安', lat: 34.26, lon: 108.94 },
  { id: '101050101', name: '哈尔滨', adm1: '黑龙江省', adm2: '哈尔滨', lat: 45.8, lon: 126.53 },
  { id: '101130101', name: '乌鲁木齐', adm1: '新疆维吾尔自治区', adm2: '乌鲁木齐', lat: 43.79, lon: 87.62 },
]

/** 简单可复现伪随机（mulberry32），以城市 id + 日期为种子 */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function dateSeed(cityId: string): number {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  return Number(cityId) * 31 + Number(day)
}

/** 城市基础温度：纬度越高越冷（12 月冬季） */
function baseTempOf(city: CityInfo): number {
  return Math.round((35 - city.lat) * 0.9 - 8)
}

/** 天气现象：随温度与随机挑选 */
const WEATHER_TEXT = ['晴', '多云', '阴', '晴间多云', '多云转晴', '小雨', '小雪', '雾']

function pickWeather(rand: () => number, temp: number): string {
  const pool = temp > 5 ? WEATHER_TEXT : ['晴', '多云', '阴', '小雪', '晴间多云', '雾']
  return pool[Math.floor(rand() * pool.length)]
}

/** 温度日变化：以小时 t 计算（最低约 5 时，最高约 14 时） */
function diurnalTemp(base: number, hour: number, amp: number): number {
  const peak = 14
  const phase = (hour - peak) / 24 * Math.PI * 2
  // cos 曲线：14 时峰值、2 时谷值
  return base + amp * Math.cos(phase)
}

function findCity(id: string): CityInfo {
  return MOCK_CITIES.find((c) => c.id === id) ?? MOCK_CITIES[0]
}

/** 模拟网络延迟，让加载态可被感知 */
function delay(ms = 250): Promise<void> {
  return new Promise((r) => setTimeout(r, ms + Math.random() * 200))
}

export interface MockApi {
  searchCities(q: string): Promise<CityInfo[]>
  getNow(id: string): Promise<WeatherNow>
  getHourly(id: string): Promise<HourlyItem[]>
  getDaily(id: string): Promise<DailyItem[]>
}

export const mockApi: MockApi = {
  async searchCities(q) {
    await delay(180)
    const kw = q.trim()
    if (!kw) return []
    return MOCK_CITIES.filter(
      (c) => c.name.includes(kw) || c.adm1.includes(kw) || c.adm2.includes(kw),
    )
  },

  async getNow(id) {
    await delay()
    const city = findCity(id)
    const rand = seededRandom(dateSeed(id))
    const base = baseTempOf(city)
    const hour = new Date().getHours()
    const temp = Math.round(diurnalTemp(base, hour, 4) * 10) / 10
    const humidity = Math.round(55 + rand() * 35)
    const pressure = Math.round(1010 + rand() * 18)
    const windSpeed = Math.round((5 + rand() * 18) * 10) / 10
    const dirs = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']
    return {
      tempC: temp,
      feelsLikeC: Math.round((temp - 1 - rand() * 2) * 10) / 10,
      text: pickWeather(rand, temp),
      humidityPct: humidity,
      pressureHpa: pressure,
      windDir: dirs[Math.floor(rand() * dirs.length)],
      windScale: String(Math.max(1, Math.round(windSpeed / 5))),
      windSpeedKmh: windSpeed,
      precipMm: rand() > 0.7 ? Math.round(rand() * 3 * 10) / 10 : 0,
      visKm: Math.round((8 + rand() * 20) * 10) / 10,
      updateTime: new Date().toISOString(),
    }
  },

  async getHourly(id) {
    await delay(320)
    const city = findCity(id)
    const rand = seededRandom(dateSeed(id) + 7)
    const base = baseTempOf(city)
    const dirs = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']
    const now = new Date()
    now.setMinutes(0, 0, 0)
    const items: HourlyItem[] = []
    for (let i = 0; i < 24; i++) {
      const t = new Date(now.getTime() + i * 3600_000)
      const hour = t.getHours()
      const temp = Math.round(diurnalTemp(base, hour, 4) * 10) / 10
      const humidity = Math.round(55 + rand() * 35)
      const precip = rand() > 0.82 ? Math.round(rand() * 4 * 10) / 10 : 0
      items.push({
        fxTime: t.toISOString(),
        tempC: temp,
        text: pickWeather(rand, temp),
        humidityPct: humidity,
        pressureHpa: Math.round(1008 + rand() * 20),
        windDir: dirs[Math.floor(rand() * dirs.length)],
        windSpeedKmh: Math.round((4 + rand() * 20) * 10) / 10,
        precipMm: precip,
      })
    }
    return items
  },

  async getDaily(id) {
    await delay(300)
    const city = findCity(id)
    const rand = seededRandom(dateSeed(id) + 13)
    const base = baseTempOf(city)
    const items: DailyItem[] = []
    const today = new Date()
    for (let i = 0; i < 7; i++) {
      const d = new Date(today.getTime() + i * 86400_000)
      const offset = (rand() - 0.5) * 6
      const hi = Math.round(base + 5 + offset)
      const lo = Math.round(base - 5 + offset)
      const dirs = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']
      items.push({
        fxDate: d.toISOString().slice(0, 10),
        tempMaxC: hi,
        tempMinC: lo,
        textDay: pickWeather(rand, hi),
        textNight: pickWeather(rand, lo),
        windDirDay: dirs[Math.floor(rand() * dirs.length)],
        windScaleDay: String(2 + Math.floor(rand() * 4)),
        precipMm: rand() > 0.6 ? Math.round(rand() * 8 * 10) / 10 : 0,
      })
    }
    return items
  },
}
