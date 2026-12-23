/**
 * 内置确定性 Mock 数据源（与前端 src/api/mock/index.ts 同一算法）
 * 未配置和风天气 API Key 时启用，保证后端独立可演示；
 * 数据按「城市 + 当前日期」生成，同一城市同一天内数值稳定，
 * 温度日变化遵循正弦曲线（凌晨最低、午后最高），湿度与温度负相关。
 */
import type { DailyItem, HourlyItem, WeatherNow } from '../types.js'
import { cityStore } from '../data/cityStore.js'
import type { WeatherProvider } from './WeatherProvider.js'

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
 * 实况数据种子：城市 + 分钟时间戳。
 * 实况观测应随刷新更新，故按分钟变化（同一分钟内稳定，保证总览与单城市实况一致）；
 * 逐小时/逐日预报仍用 dateSeed（当日稳定，预报不随分钟漂移）。
 */
function nowSeed(cityId: string): number {
  const minute = Math.floor(Date.now() / 60000)
  return Number(cityId) * 31 + minute
}

/** 城市基础温度：纬度越高越冷 */
function baseTempOf(lat: number): number {
  return Math.round((35 - lat) * 0.9 - 8)
}

const WEATHER_TEXT = ['晴', '多云', '阴', '晴间多云', '多云转晴', '小雨', '小雪', '雾']

function pickWeather(rand: () => number, temp: number): string {
  const pool = temp > 5 ? WEATHER_TEXT : ['晴', '多云', '阴', '小雪', '晴间多云', '雾']
  return pool[Math.floor(rand() * pool.length)]
}

/** 温度日变化：以小时 t 计算（最低约 5 时，最高约 14 时） */
function diurnalTemp(base: number, hour: number, amp: number): number {
  const peak = 14
  const phase = ((hour - peak) / 24) * Math.PI * 2
  return base + amp * Math.cos(phase)
}

const WIND_DIRS = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']

/** 冬季昼长粗略模型：纬度越高白昼越短，返回当地时间 HH:mm（与前端 mock 同算法） */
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

function resolveCity(locationId: string) {
  const city = cityStore.findById(locationId) ?? cityStore.findByName(locationId)
  if (!city) {
    throw new Error(`未收录的城市或 LocationID：${locationId}`)
  }
  return city
}

function genNow(locationId: string): WeatherNow {
  const city = resolveCity(locationId)
  const rand = seededRandom(nowSeed(city.id))
  const base = baseTempOf(city.lat)
  const hour = new Date().getHours()
  const temp = Math.round(diurnalTemp(base, hour, 4) * 10) / 10
  const humidity = Math.round(55 + rand() * 35)
  const pressure = Math.round(1010 + rand() * 18)
  const windSpeed = Math.round((5 + rand() * 18) * 10) / 10
  return {
    tempC: temp,
    feelsLikeC: Math.round((temp - 1 - rand() * 2) * 10) / 10,
    text: pickWeather(rand, temp),
    humidityPct: humidity,
    pressureHpa: pressure,
    windDir: WIND_DIRS[Math.floor(rand() * WIND_DIRS.length)],
    windScale: String(Math.max(1, Math.round(windSpeed / 5))),
    windSpeedKmh: windSpeed,
    precipMm: rand() > 0.7 ? Math.round(rand() * 3 * 10) / 10 : 0,
    visKm: Math.round((8 + rand() * 20) * 10) / 10,
    updateTime: new Date().toISOString(),
  }
}

function genHourly(locationId: string): HourlyItem[] {
  const city = resolveCity(locationId)
  const rand = seededRandom(dateSeed(city.id) + 7)
  const base = baseTempOf(city.lat)
  const now = new Date()
  now.setMinutes(0, 0, 0)
  const items: HourlyItem[] = []
  for (let i = 0; i < 24; i++) {
    const t = new Date(now.getTime() + i * 3_600_000)
    const hour = t.getHours()
    const temp = Math.round(diurnalTemp(base, hour, 4) * 10) / 10
    items.push({
      fxTime: t.toISOString(),
      tempC: temp,
      text: pickWeather(rand, temp),
      humidityPct: Math.round(55 + rand() * 35),
      pressureHpa: Math.round(1008 + rand() * 20),
      windDir: WIND_DIRS[Math.floor(rand() * WIND_DIRS.length)],
      windSpeedKmh: Math.round((4 + rand() * 20) * 10) / 10,
      precipMm: rand() > 0.82 ? Math.round(rand() * 4 * 10) / 10 : 0,
    })
  }
  return items
}

function genDaily(locationId: string, days: number): DailyItem[] {
  const city = resolveCity(locationId)
  const rand = seededRandom(dateSeed(city.id) + 13)
  const base = baseTempOf(city.lat)
  const { sunrise, sunset } = daylightTimes(city.lat)
  const items: DailyItem[] = []
  const today = new Date()
  for (let i = 0; i < days; i++) {
    const d = new Date(today.getTime() + i * 86_400_000)
    const offset = (rand() - 0.5) * 6
    const hi = Math.round(base + 5 + offset)
    const lo = Math.round(base - 5 + offset)
    items.push({
      fxDate: localDateStr(d),
      tempMaxC: hi,
      tempMinC: lo,
      textDay: pickWeather(rand, hi),
      textNight: pickWeather(rand, lo),
      sunrise,
      sunset,
      windDirDay: WIND_DIRS[Math.floor(rand() * WIND_DIRS.length)],
      windScaleDay: String(2 + Math.floor(rand() * 4)),
      precipMm: rand() > 0.6 ? Math.round(rand() * 8 * 10) / 10 : 0,
    })
  }
  return items
}

export const mockProvider: WeatherProvider = {
  name: 'mock',
  getNow: async (id) => genNow(id),
  getHourly: async (id) => genHourly(id),
  getDaily: async (id, days) => genDaily(id, days),
}
