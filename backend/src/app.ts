/**
 * Express 应用组装：
 * 统一响应包装、CORS、请求日志、/api 路由、
 * 生产模式静态托管前端构建产物（单端口部署）与优雅错误处理。
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import type { AppConfig } from './config.js'
import { cityStore } from './data/cityStore.js'
import { cityRouter } from './routes/city.js'
import { weatherRouter } from './routes/weather.js'
import { WeatherService } from './services/weatherService.js'
import { rateLimiter } from './utils/rateLimit.js'
import { BizError, fail, ok } from './utils/response.js'

export interface AppContext {
  app: express.Express
  service: WeatherService
  config: AppConfig
  startedAt: number
}

export function createApp(config: AppConfig): AppContext {
  const service = new WeatherService(config)
  const startedAt = Date.now()
  const app = express()
  app.disable('x-powered-by')
  app.use(cors())
  app.use(express.json())

  // 基础限流（按客户端 IP）：保护上游配额，防止总览/force 请求被放大滥用
  app.use('/api', rateLimiter({ windowMs: 60_000, max: 300 }))

  // 请求日志（含耗时）
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now()
    res.on('finish', () => {
      const ms = Date.now() - start
      console.log(`[api] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`)
    })
    next()
  })

  // 健康检查
  app.get('/api/health', (_req, res) => {
    res.json(
      ok({
        status: 'ok',
        provider: service.providerName,
        cities: cityStore.all.length,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        version: '0.9.0',
      }),
    )
  })

  // 业务路由
  app.use('/api/city', cityRouter())
  app.use('/api/weather', weatherRouter(service))

  // /api 未匹配路由 → JSON 404（保持统一响应结构）
  app.use('/api', (_req, res) => {
    res.status(404).json(fail(40400, '接口不存在'))
  })

  // 生产模式：静态托管前端构建产物（frontend/dist 存在时生效），SPA 回退到 index.html
  const staticDir = config.staticDir ? path.resolve(process.cwd(), config.staticDir) : null
  if (staticDir && existsSync(staticDir)) {
    app.use(
      express.static(staticDir, {
        index: 'index.html',
        setHeaders: (res, filePath) => {
          // index.html 不缓存，静态资源缓存 1 小时，避免重新部署后旧 bundle 滞留
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache')
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600')
          }
        },
      }),
    )
    // 仅排除 /api 与 /api/xxx；/apixxx 之类路径仍回退 SPA（此前正则误伤）
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'))
    })
    console.log(`[app] 静态托管前端产物：${staticDir}`)
  }

  // 统一错误处理：业务错误返回对应状态码，未知错误返回 500
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof BizError) {
      res.status(err.httpStatus).json(fail(err.code, err.message))
      return
    }
    // body-parser JSON 解析失败（畸形请求体）按 400 返回，而非 500
    if (err instanceof SyntaxError && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json(fail(40000, '请求体不是合法的 JSON'))
      return
    }
    console.error('[app] 未捕获异常：', err)
    res.status(500).json(fail(50000, '服务内部错误'))
  })

  return { app, service, config, startedAt }
}
