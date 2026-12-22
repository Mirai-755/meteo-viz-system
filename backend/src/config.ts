/**
 * 环境配置加载（dotenv + 环境变量，均有安全默认值）
 */
import 'dotenv/config'

export interface JwtConfig {
  /** 私钥文件路径（相对 backend 目录或绝对路径） */
  privateKeyPath: string
  /** 或直接以 PEM 文本提供私钥（与 privateKeyPath 二选一，路径优先） */
  privateKeyPem: string
  /** 凭据 ID（控制台-项目管理-凭据） */
  kid: string
  /** 开发者 ID（控制台-设置，Q 开头 10 位） */
  iss: string
  /** 项目 ID（控制台-项目管理） */
  sub: string
}

export interface AppConfig {
  port: number
  qweather: {
    /** 专属 API Host（控制台-设置），例如 https://xxx.re.qweatherapi.com */
    host: string
    timeoutMs: number
    /** JWT 认证凭据；齐全时启用和风真实数据，否则降级内置 Mock */
    jwt: JwtConfig
  }
  cache: {
    nowTtlMs: number
    hourlyTtlMs: number
    dailyTtlMs: number
    overviewTtlMs: number
  }
  overview: {
    concurrency: number
  }
  /** 生产模式静态托管目录（前端构建产物），null 表示不托管 */
  staticDir: string | null
}

function intOf(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function loadConfig(): AppConfig {
  return {
    port: intOf('PORT', 3000),
    qweather: {
      host: (process.env.QW_API_HOST ?? '').trim().replace(/\/+$/, ''),
      timeoutMs: intOf('QW_TIMEOUT_MS', 8000),
      jwt: {
        privateKeyPath: (process.env.QW_JWT_PRIVATE_KEY_PATH ?? '').trim(),
        privateKeyPem: (process.env.QW_JWT_PRIVATE_KEY ?? '').trim(),
        kid: (process.env.QW_JWT_KID ?? '').trim(),
        iss: (process.env.QW_JWT_ISS ?? '').trim(),
        sub: (process.env.QW_JWT_SUB ?? '').trim(),
      },
    },
    cache: {
      nowTtlMs: intOf('CACHE_NOW_TTL_MS', 10 * 60 * 1000),
      hourlyTtlMs: intOf('CACHE_HOURLY_TTL_MS', 60 * 60 * 1000),
      dailyTtlMs: intOf('CACHE_DAILY_TTL_MS', 2 * 60 * 60 * 1000),
      overviewTtlMs: intOf('CACHE_OVERVIEW_TTL_MS', 10 * 60 * 1000),
    },
    overview: {
      concurrency: Math.min(intOf('OVERVIEW_CONCURRENCY', 10), 50),
    },
    staticDir: (process.env.STATIC_DIR ?? '../frontend/dist').trim() || null,
  }
}

/** JWT 凭据是否齐全（可启用和风真实数据） */
export function isQWeatherEnabled(cfg: AppConfig['qweather']): boolean {
  return Boolean(
    cfg.host &&
      cfg.jwt.kid &&
      cfg.jwt.iss &&
      cfg.jwt.sub &&
      (cfg.jwt.privateKeyPath || cfg.jwt.privateKeyPem),
  )
}
