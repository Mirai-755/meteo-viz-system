/**
 * 天气路由：实况 / 全国总览 / 逐小时 / 逐日
 */
import { Router } from 'express'
import { cityStore } from '../data/cityStore.js'
import type { WeatherService } from '../services/weatherService.js'
import type { CityInfo } from '../types.js'
import { rateLimiter } from '../utils/rateLimit.js'
import { BizError, ok } from '../utils/response.js'

/** 解析 location 参数：支持 LocationID 与城市名 */
function resolveCity(location: string): CityInfo {
  if (!location) throw new BizError(400, 40001, '缺少参数 location')
  const city = cityStore.findById(location) ?? cityStore.findByName(location)
  if (!city) throw new BizError(404, 40401, `未收录的城市或 LocationID：${location}`)
  return city
}

/** 解析 force 参数：手动刷新时传 force=1，绕过服务端 TTL 缓存 */
function isForce(query: unknown): boolean {
  return String(query ?? '') === '1' || String(query ?? '') === 'true'
}

/** force=1 专用限流（每 IP 每分钟最多 6 次）：force 绕过全部缓存，会触发最多 355 城全量抓取 */
const forceLimiter = rateLimiter({
  windowMs: 60_000,
  max: 6,
  key: (req) => `${req.ip ?? 'unknown'}:force`,
})

export function weatherRouter(service: WeatherService): Router {
  const router = Router()

  // 仅对 force 请求计数，普通请求不受影响
  router.use((req, _res, next) => {
    if (isForce(req.query.force)) {
      forceLimiter(req, _res, next)
      return
    }
    next()
  })

  router.get('/now', async (req, res, next) => {
    try {
      const city = resolveCity(String(req.query.location ?? ''))
      const now = await service.getNow(city.id, isForce(req.query.force))
      res.json(ok({ cityId: city.id, cityName: city.name, now }))
    } catch (e) {
      next(e)
    }
  })

  router.get('/overview', async (req, res, next) => {
    try {
      const map = await service.getOverview(isForce(req.query.force))
      res.json(ok(map))
    } catch (e) {
      next(e)
    }
  })

  router.get('/hourly', async (req, res, next) => {
    try {
      const city = resolveCity(String(req.query.location ?? ''))
      const items = await service.getHourly(city.id, isForce(req.query.force))
      res.json(ok({ location: city.id, items }))
    } catch (e) {
      next(e)
    }
  })

  router.get('/daily', async (req, res, next) => {
    try {
      const city = resolveCity(String(req.query.location ?? ''))
      const daysRaw = Number(req.query.days ?? 7)
      const days = Number.isFinite(daysRaw) ? Math.min(Math.max(Math.trunc(daysRaw), 1), 7) : 7
      const items = await service.getDaily(city.id, days, isForce(req.query.force))
      res.json(ok({ location: city.id, items }))
    } catch (e) {
      next(e)
    }
  })

  return router
}
