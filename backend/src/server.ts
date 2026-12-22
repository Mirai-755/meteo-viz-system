/**
 * 服务入口：加载配置 → 组装应用 → 监听端口
 * 附带缓存定期清扫与优雅停机（SIGINT / SIGTERM）。
 */
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { cityStore } from './data/cityStore.js'

const config = loadConfig()
const { app, service, startedAt } = createApp(config)

// 缓存定期清扫（防止内存膨胀）
setInterval(() => {
  const removed = service.sweep()
  if (removed > 0) console.log(`[cache] 清理过期缓存条目 ${removed} 个`)
}, 5 * 60 * 1000).unref()

const server = app.listen(config.port, () => {
  console.log('==============================================')
  console.log('  气象要素可视化系统 · 后端服务已启动')
  console.log(`  端口      : http://localhost:${config.port}`)
  console.log(`  数据源    : ${service.providerName}（${service.providerName === 'qweather' ? '和风天气 API' : '内置确定性 Mock'}）`)
  console.log(`  城市库    : ${cityStore.all.length} 个城市`)
  console.log(`  启动耗时  : ${Date.now() - startedAt} ms`)
  console.log('  健康检查  : /api/health')
  console.log('==============================================')
})

/** 优雅停机 */
function shutdown(signal: string): void {
  console.log(`\n[server] 收到 ${signal}，正在关闭服务...`)
  server.close(() => {
    console.log('[server] 已关闭，再见。')
    process.exit(0)
  })
  // 兜底：3 秒内未关闭则强制退出
  setTimeout(() => process.exit(0), 3000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
