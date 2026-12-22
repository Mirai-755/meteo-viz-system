/**
 * 环境配置加载（dotenv + 环境变量，均有安全默认值）
 */
import 'dotenv/config'

export interface AppConfig {
  port: number
  qweather: {
    /** 和风天气 API Key；空字符串表示未配置，将使用内置 Mock 数据源 */
    key: string
    host: string
    timeoutMs: number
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
      key: (process.env.QW_API_KEY ?? '').trim(),
      host: (process.env.QW_API_HOST ?? 'https://devapi.qweather.com').replace(/\/+$/, ''),
      timeoutMs: intOf('QW_TIMEOUT_MS', 8000),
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
