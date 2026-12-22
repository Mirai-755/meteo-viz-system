/**
 * 城市路由：GET /api/city/search
 */
import { Router } from 'express'
import { cityStore } from '../data/cityStore.js'
import { ok } from '../utils/response.js'

export function cityRouter(): Router {
  const router = Router()

  router.get('/search', (req, res) => {
    const q = String(req.query.q ?? '').trim()
    const limitRaw = Number(req.query.limit ?? 20)
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 50) : 20
    if (!q) {
      res.json(ok([]))
      return
    }
    res.json(ok(cityStore.search(q, limit)))
  })

  return router
}
