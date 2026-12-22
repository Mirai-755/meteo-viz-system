/**
 * 天气路由：实况 / 全国总览 / 逐小时 / 逐日
 */
import { Router } from 'express'
import { cityStore } from '../data/cityStore.js'
import type { WeatherService } from '../services/weatherService.js'
import type { CityInfo } from '../types.js'
import { BizError, ok } from '../utils/response.js'

/** 解析 location 参数：支持 LocationID 与城市名 */
function resolveCity(location: string): CityInfo {
  if (!location) throw new BizError(400, 40001, '缺少参数 location')
  const city = cityStore.findById(location) ?? cityStore.findByName(location)
  if (!city) throw new BizError(404, 40401, `未收录的城市或 LocationID：${location}`)
  return city
}

export function weatherRouter(service: WeatherService): Router {
  const router = Router()

  router.get('/now', async (req, res, next) => {
    try {
      const city = resolveCity(String(req.query.location ?? ''))
      const now = await service.getNow(city.id)
      res.json(ok({ cityId: city.id, cityName: city.name, now }))
    } catch (e) {
      next(e)
    }
  })

  router.get('/overview', async (_req, res, next) => {
    try {
      const map = await service.getOverview()
      res.json(ok(map))
    } catch (e) {
      next(e)
    }
  })

  router.get('/hourly', async (req, res, next) => {
    try {
      const city = resolveCity(String(req.query.location ?? ''))
      const items = await service.getHourly(city.id)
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
      const items = await service.getDaily(city.id, days)
      res.json(ok({ location: city.id, items }))
    } catch (e) {
      next(e)
    }
  })

  return router
}
