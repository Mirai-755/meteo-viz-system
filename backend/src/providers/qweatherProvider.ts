/**
 * 和风天气数据源（JWT 认证，专属 API Host）
 * - 使用 Node 内置 crypto 以 Ed25519 私钥签名生成 JWT（无第三方依赖）
 * - JWT 有效期 24 小时，到期前 60 秒内自动刷新；请求返回 401 时强制换发并重试一次
 * - 负责上游原始字段 → 内部契约（types.ts）的归一化
 */
import { createPrivateKey, sign, type KeyObject } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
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
    sunrise: string
    sunset: string
    windDirDay: string
    windScaleDay: string
    precip: string
  }>
}

const QW_ERROR_MESSAGES: Record<string, string> = {
  '204': '请求成功，但该地区暂无可返回的数据',
  '400': '请求错误（参数不合法）',
  '401': '认证失败（JWT 无效、过期或凭据不匹配）',
  '402': '超过访问次数或余额不足',
  '403': '无权限访问该资源或地区（或 API Host 不匹配）',
  '404': '请求的数据或地区不存在',
  '429': '请求过于频繁，触发限流',
  '500': '上游服务无响应或内部错误',
}

/** JWT 有效期：24 小时（官方允许的最大时长），提前 60 秒刷新 */
const JWT_TTL_SEC = 24 * 60 * 60
const JWT_REFRESH_MARGIN_SEC = 60

function num(s: string | undefined, fallback = 0): number {
  const n = Number(s)
  return Number.isFinite(n) ? n : fallback
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url')
}

export class QWeatherProvider implements WeatherProvider {
  readonly name = 'qweather' as const
  private host: string
  private timeoutMs: number
  private kid: string
  private iss: string
  private sub: string
  private privateKey: KeyObject
  private token = ''
  private tokenExpSec = 0

  constructor(config: AppConfig['qweather']) {
    const jwt = config.jwt
    if (!jwt.kid || !jwt.iss || !jwt.sub) {
      throw new Error('JWT 凭据不完整（kid/iss/sub 缺失），无法创建 QWeatherProvider')
    }
    this.host = config.host
    this.timeoutMs = config.timeoutMs
    this.kid = jwt.kid
    this.iss = jwt.iss
    this.sub = jwt.sub
    this.privateKey = this.loadPrivateKey(jwt)
  }

  /** 加载 Ed25519 私钥：优先文件路径（相对 backend 目录或绝对），其次环境变量 PEM 文本 */
  private loadPrivateKey(jwt: AppConfig['qweather']['jwt']): KeyObject {
    let pem = jwt.privateKeyPem
    if (jwt.privateKeyPath) {
      const candidates = [jwt.privateKeyPath, path.resolve(process.cwd(), jwt.privateKeyPath)]
      const file = candidates.find((p) => existsSync(p))
      if (!file) {
        throw new Error(`JWT 私钥文件不存在：${jwt.privateKeyPath}`)
      }
      pem = readFileSync(file, 'utf-8')
    }
    if (!pem.trim()) {
      throw new Error('JWT 私钥未配置（QW_JWT_PRIVATE_KEY_PATH / QW_JWT_PRIVATE_KEY）')
    }
    const key = createPrivateKey(pem)
    if (key.asymmetricKeyType !== 'ed25519') {
      throw new Error(`JWT 私钥类型无效：${key.asymmetricKeyType}（要求 Ed25519）`)
    }
    return key
  }

  /** 生成 JWT（header.payload.signature，Ed25519 + Base64URL） */
  private signJwt(): { token: string; expSec: number } {
    const header = base64url(JSON.stringify({ alg: 'EdDSA', kid: this.kid }))
    const iat = Math.floor(Date.now() / 1000) - 30
    const exp = iat + JWT_TTL_SEC
    const payload = base64url(JSON.stringify({ iss: this.iss, sub: this.sub, iat, exp }))
    const signingInput = `${header}.${payload}`
    const signature = sign(null, Buffer.from(signingInput), this.privateKey).toString('base64url')
    return { token: `${signingInput}.${signature}`, expSec: exp }
  }

  /** 获取有效 JWT：过期前 60 秒内自动换发 */
  private ensureToken(): string {
    const nowSec = Math.floor(Date.now() / 1000)
    if (this.token && nowSec < this.tokenExpSec - JWT_REFRESH_MARGIN_SEC) {
      return this.token
    }
    const { token, expSec } = this.signJwt()
    this.token = token
    this.tokenExpSec = expSec
    console.log(`[qweather] JWT 已签发/刷新（有效期至 ${new Date(expSec * 1000).toISOString()}）`)
    return token
  }

  private async fetchJson<T>(
    pathname: string,
    params: Record<string, string>,
    allowRetry = true,
  ): Promise<T> {
    const url = new URL(this.host + pathname)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)

    let resp: Response
    try {
      resp = await fetch(url, {
        headers: { Authorization: `Bearer ${this.ensureToken()}` },
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch {
      throw new Error('上游天气服务请求超时，请稍后重试')
    }

    // 401 认证失败：强制换发 token 重试一次（并发场景下 token 可能刚过期）
    if (resp.status === 401 && allowRetry) {
      this.token = ''
      this.tokenExpSec = 0
      return this.fetchJson<T>(pathname, params, false)
    }
    if (!resp.ok) {
      throw new Error(`上游天气服务响应异常（HTTP ${resp.status}）`)
    }
    return (await resp.json()) as T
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
    const n = body.now
    if (!n) {
      throw new Error('[weather/now] 上游业务码正常但未返回实况数据（now 字段缺失）')
    }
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
      sunrise: d.sunrise,
      sunset: d.sunset,
      windDirDay: d.windDirDay,
      windScaleDay: d.windScaleDay,
      precipMm: num(d.precip),
    }))
    return items.slice(0, Math.max(1, Math.min(days, items.length)))
  }
}
