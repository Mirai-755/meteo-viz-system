/**
 * 内存固定窗口限流中间件（按客户端 IP 计数）。
 * 用于保护上游配额：总览接口一次抓取最多 355 个城市，force=1 绕过全部缓存，
 * 若不限流可被并发/脚本请求成倍放大上游调用量。
 */
import type { NextFunction, Request, Response } from 'express'
import { BizError } from './response.js'

export interface RateLimitOptions {
  /** 窗口时长（毫秒） */
  windowMs: number
  /** 窗口内最大请求数 */
  max: number
  /** 自定义限流键（缺省按客户端 IP） */
  key?: (req: Request) => string
}

interface HitEntry {
  count: number
  resetAt: number
}

export function rateLimiter({ windowMs, max, key }: RateLimitOptions) {
  const hits = new Map<string, HitEntry>()

  return (req: Request, _res: Response, next: NextFunction): void => {
    const k = key ? key(req) : (req.ip ?? 'unknown')
    const now = Date.now()
    const entry = hits.get(k)
    if (!entry || now >= entry.resetAt) {
      hits.set(k, { count: 1, resetAt: now + windowMs })
      next()
      return
    }
    if (entry.count >= max) {
      next(new BizError(429, 42901, '请求过于频繁，请稍后重试'))
      return
    }
    entry.count += 1
    // 防止长时间运行后 Map 无限增长：偶尔清理过期条目
    if (hits.size > 10000) {
      for (const [hk, hv] of hits) {
        if (now >= hv.resetAt) hits.delete(hk)
      }
    }
    next()
  }
}
