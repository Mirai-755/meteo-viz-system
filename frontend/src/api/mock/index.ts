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
import { CITIES } from '@/config/cities'
import { COUNTIES } from '@/config/counties'
import { stripAdminSuffix } from '@/utils/cityName'

/** 内置城市库（兼容旧引用，实际数据见 config/cities.ts，仅地级市观测场；县级市值由前端插值派生） */
export const MOCK_CITIES = CITIES

/** 全量可搜索城市（地级市 + 全部县级行政区，含县 / 县级市 / 市辖区），供搜索候选与详情生成 */
const ALL_CITIES: CityInfo[] = [...CITIES, ...COUNTIES]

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

/** 本地日期（YYYY-MM-DD）：预报日期按本地时区展示，避免 UTC 跨日导致「今天」错一天 */
function localDateStr(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function dateSeed(cityId: string): number {
  const day = localDateStr(new Date()).replace(/-/g, '')
  return Number(cityId) * 31 + Number(day)
}

/**
 * 实况数据种子：城市 + 分钟时间戳（与后端 mockProvider 一致）。
 * 实况随刷新更新（同一分钟内稳定），逐小时/逐日仍用 dateSeed（当日稳定）。
 */
function nowSeed(cityId: string): number {
  const minute = Math.floor(Date.now() / 60000)
  return Number(cityId) * 31 + minute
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

/** 冬季昼长粗略模型：纬度越高白昼越短，返回当地时间 HH:mm（与后端 mock 同算法） */
function daylightTimes(lat: number): { sunrise: string; sunset: string } {
  const rise = 6.5 + Math.max(0, lat - 20) * 0.04
  const set = 18.0 - Math.max(0, lat - 20) * 0.05
  const hhmm = (h: number) => {
    const hh = Math.floor(h)
    const mm = Math.round((h - hh) * 60)
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  }
  return { sunrise: hhmm(rise), sunset: hhmm(set) }
}

function findCity(id: string): CityInfo {
  const city = ALL_CITIES.find((c) => c.id === id)
  if (!city) {
    // 未知 LocationID 直接报错（与后端 mockProvider 行为一致），
    // 不再静默回退北京生成「错误城市」的数据
    throw new Error(`未收录的城市或 LocationID：${id}`)
  }
  return city
}

/** 生成单个城市的实况数据（纯函数、不含网络延迟，供 getNow 与 getAllNow 共用） */
function genNow(city: CityInfo): WeatherNow {
  const rand = seededRandom(nowSeed(city.id))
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
}

/** 模拟网络延迟，让加载态可被感知 */
function delay(ms = 250): Promise<void> {
  return new Promise((r) => setTimeout(r, ms + Math.random() * 200))
}

export interface MockApi {
  searchCities(q: string): Promise<CityInfo[]>
  getNow(id: string): Promise<WeatherNow>
  getAllNow(): Promise<Record<string, WeatherNow>>
  getHourly(id: string): Promise<HourlyItem[]>
  getDaily(id: string): Promise<DailyItem[]>
}

export const mockApi: MockApi = {
  async searchCities(q) {
    await delay(180)
    const kw = q.trim()
    if (!kw) return []
    const kwNorm = stripAdminSuffix(kw)
    const kwLower = kw.toLowerCase()
    const starts: CityInfo[] = []
    const contains: CityInfo[] = []
    for (const c of ALL_CITIES) {
      const name = c.name
      const nameLower = name.toLowerCase()
      const nameNorm = stripAdminSuffix(name)
      if (
        nameLower.startsWith(kwLower) ||
        (kwNorm !== '' && nameNorm.startsWith(kwNorm)) ||
        c.adm1.startsWith(kw)
      ) {
        starts.push(c)
      } else if (
        name.includes(kw) ||
        (kwNorm !== '' && nameNorm.includes(kwNorm)) ||
        c.adm1.includes(kw) ||
        c.adm2.includes(kw)
      ) {
        contains.push(c)
      }
      if (starts.length >= 50) break
    }
    return [...starts, ...contains].slice(0, 50)
  },

  async getNow(id) {
    await delay()
    return genNow(findCity(id))
  },

  async getAllNow() {
    await delay(200)
    const map: Record<string, WeatherNow> = {}
    for (const c of MOCK_CITIES) map[c.id] = genNow(c)
    return map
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
    const { sunrise, sunset } = daylightTimes(city.lat)
    const items: DailyItem[] = []
    const today = new Date()
    for (let i = 0; i < 7; i++) {
      const d = new Date(today.getTime() + i * 86400_000)
      const offset = (rand() - 0.5) * 6
      const hi = Math.round(base + 5 + offset)
      const lo = Math.round(base - 5 + offset)
      const dirs = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']
      items.push({
        fxDate: localDateStr(d),
        tempMaxC: hi,
        tempMinC: lo,
        textDay: pickWeather(rand, hi),
        textNight: pickWeather(rand, lo),
        sunrise,
        sunset,
        windDirDay: dirs[Math.floor(rand() * dirs.length)],
        windScaleDay: String(2 + Math.floor(rand() * 4)),
        precipMm: rand() > 0.6 ? Math.round(rand() * 8 * 10) / 10 : 0,
      })
    }
    return items
  },
}
