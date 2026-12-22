/**
 * 和风天气 API v7 数据源（devapi.qweather.com）
 * 负责上游原始字段 → 内部契约（types.ts）的归一化，
 * 前端与 Mock 数据源均不感知上游字段结构。
 */
import type { AppConfig } from '../config.js'
import type { DailyItem, HourlyItem, WeatherNow } from '../types.js'
import type { WeatherProvider } from './WeatherProvider.js'

interface QwNowResp {
  code: string
  now?: {
    obsTime: string
    temp: string
    feelsLike: string
    text: string
    windDir: string
    windScale: string
    windSpeed: string
    humidity: string
    precip: string
    pressure: string
    vis: string
  }
}

interface QwHourlyResp {
  code: string
  hourly?: Array<{
    fxTime: string
    temp: string
    text: string
    windDir: string
    windScale: string
    windSpeed: string
    humidity: string
    precip: string
    pressure: string
  }>
}

interface QwDailyResp {
  code: string
  daily?: Array<{
    fxDate: string
    tempMax: string
    tempMin: string
    textDay: string
    textNight: string
    windDirDay: string
    windScaleDay: string
    precip: string
  }>
}

const QW_ERROR_MESSAGES: Record<string, string> = {
  '204': '请求成功，但该地区暂无可返回的数据',
  '400': '请求错误（参数不合法）',
  '401': 'API Key 无效或未认证',
  '402': '超过访问次数或余额不足',
  '403': '无权限访问该资源或地区',
  '404': '请求的数据或地区不存在',
  '429': '请求过于频繁，触发限流',
  '500': '上游服务无响应或内部错误',
}

function num(s: string | undefined, fallback = 0): number {
  const n = Number(s)
  return Number.isFinite(n) ? n : fallback
}

export class QWeatherProvider implements WeatherProvider {
  readonly name = 'qweather' as const
  private key: string
  private host: string
  private timeoutMs: number

  constructor(config: AppConfig['qweather']) {
    if (!config.key) {
      throw new Error('和风天气 API Key 未配置，无法创建 QWeatherProvider')
    }
    this.key = config.key
    this.host = config.host
    this.timeoutMs = config.timeoutMs
  }

  private async fetchJson<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = new URL(this.host + path)
    url.searchParams.set('key', this.key)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)

    let resp: Response
    try {
      resp = await fetch(url, { signal: AbortSignal.timeout(this.timeoutMs) })
    } catch {
      throw new Error('上游天气服务请求超时，请稍后重试')
    }
    if (!resp.ok) {
      throw new Error(`上游天气服务响应异常（HTTP ${resp.status}）`)
    }
    const body = (await resp.json()) as T
    return body
  }

  /** 校验上游业务码，非 200 抛出带可读信息的错误 */
  private assertOk(code: string, endpoint: string): void {
    if (code === '200') return
    const detail = QW_ERROR_MESSAGES[code] ?? `上游返回未知错误码 ${code}`
    throw new Error(`[${endpoint}] ${detail}`)
  }

  async getNow(locationId: string): Promise<WeatherNow> {
    const body = await this.fetchJson<QwNowResp>('/v7/weather/now', { location: locationId })
    this.assertOk(body.code, 'weather/now')
    const n = body.now!
    return {
      tempC: num(n.temp),
      feelsLikeC: num(n.feelsLike),
      text: n.text,
      humidityPct: num(n.humidity),
      pressureHpa: num(n.pressure),
      windDir: n.windDir,
      windScale: n.windScale,
      windSpeedKmh: num(n.windSpeed),
      precipMm: num(n.precip),
      visKm: num(n.vis),
      updateTime: n.obsTime,
    }
  }

  async getHourly(locationId: string): Promise<HourlyItem[]> {
    const body = await this.fetchJson<QwHourlyResp>('/v7/weather/24h', { location: locationId })
    this.assertOk(body.code, 'weather/24h')
    return (body.hourly ?? []).map((h) => ({
      fxTime: h.fxTime,
      tempC: num(h.temp),
      text: h.text,
      humidityPct: num(h.humidity),
      pressureHpa: num(h.pressure),
      windDir: h.windDir,
      windSpeedKmh: num(h.windSpeed),
      precipMm: num(h.precip),
    }))
  }

  async getDaily(locationId: string, days: number): Promise<DailyItem[]> {
    const body = await this.fetchJson<QwDailyResp>('/v7/weather/7d', { location: locationId })
    this.assertOk(body.code, 'weather/7d')
    const items = (body.daily ?? []).map((d) => ({
      fxDate: d.fxDate,
      tempMaxC: num(d.tempMax),
      tempMinC: num(d.tempMin),
      textDay: d.textDay,
      textNight: d.textNight,
      windDirDay: d.windDirDay,
      windScaleDay: d.windScaleDay,
      precipMm: num(d.precip),
    }))
    return items.slice(0, Math.max(1, Math.min(days, items.length)))
  }
}
