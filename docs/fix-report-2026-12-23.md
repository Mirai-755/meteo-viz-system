# 逻辑复审修复报告（2026-12-23）

> 依据 2026-12-23 全项目逻辑复审报告，修复其中**已确认**的问题。
> 本轮不涉及：P1-1（前端 8s 超时 vs 后端总览冷缓存耗时，标注为疑似，已做超时放宽缓解）、
> P2-5（refreshNow 与 loadCity 写回竞态，标注为疑似）。

---

## 修复清单

### P0-1 后端故障时静默展示伪造数据（已修复）

- **问题**：`withFallback` 在 `VITE_USE_MOCK=false` 时仍会对任意后端错误（超时/502/断网）静默降级为本地 Mock，用户无感知地看到假数据，且与 `.env.local` 注释「不再静默降级，直接报错」矛盾。
- **修复**：`frontend/src/api/http.ts` —— 真实数据模式下失败直接上抛，不再调用 Mock 兜底；错误经 store 的 `error` / `overviewError` 呈现（详情面板可重试，页脚显示总览失败原因）。
- **影响面**：总览/实况/逐小时/逐日/搜索全部接口的错误路径。

### P0-2 总览失败结果被缓存 + 前端旧栅格残留（已修复）

- **问题**：后端 `getOverview` 把空/残缺结果写入 overviewCache（空对象为 truthy），10 分钟 TTL 内持续返回坏数据；前端拿到空数据后旧插值覆盖层不清理，地图残留过期颜色且无提示。
- **修复**：
  - `backend/src/services/weatherService.ts` —— 抓取结果为空时**不写入缓存**（保留旧缓存兜底），部分失败仍按设计容错并缓存；
  - `frontend/src/components/MapView.vue` —— `buildStations` 为空时移除覆盖层并清空图例，不再静默保留旧栅格。

### P0-3 总览重复执行与无鉴权限流（已修复）

- **问题**：总览缓存过期瞬间的并发请求各自触发全量 355 城抓取；`force=1` 绕过全部缓存且无任何限流，CORS 全开时可被任意页面放大调用、耗尽上游配额。
- **修复**：
  - `backend/src/services/weatherService.ts` —— 新增 **single-flight**：并发请求共享同一次全量抓取（`overviewInFlight`）；
  - `backend/src/utils/rateLimit.ts`（新增）—— 内存固定窗口限流中间件；
  - `backend/src/app.ts` —— `/api` 全局限流 300 次/分钟/IP；
  - `backend/src/routes/weather.ts` —— `force=1` 专用限流 6 次/分钟/IP，超限返回 429（普通请求不受影响）。
- **说明**：CORS 保持全开以兼容开发期直连，配额保护由限流承担。

### P1-1（疑似）缓解：总览请求超时放宽

- **问题**：axios 实例 8s 超时 < 后端总览冷缓存耗时（355 城 / 并发 10 × 每城最多 8s）。
- **缓解**：`frontend/src/api/weather.ts` —— 总览请求单独放宽到 90s（`request` 新增 `timeoutMs` 参数，其余接口仍为 8s）。未放宽的部分失败场景现在会**诚实地报错**（配合 P0-1 修复），而不是展示假数据。

### P2-1 Worker 崩溃后渲染永久挂起（已修复）

- **问题**：`interpClient` 的 `worker.onerror` 只回退挂起请求但未重建 worker，后续请求 postMessage 到已终止的 worker 永无响应，且 pending 无超时。
- **修复**：`frontend/src/utils/interpClient.ts`
  - `onerror` 回退全部挂起请求后 **terminate 并置空 worker**，下次自动重建；
  - 每个渲染请求新增 **15s 兜底超时**，超时回退主线程渲染（worker 死锁/消息丢失也不会卡死）；
  - `postMessage` 失败即时回退；迟到的 worker 结果位图自动 `close()` 释放；
  - `disposeInterpWorker` 以 reject 收尾挂起请求，不再悬挂 Promise。

### P2-2 生产构建缺省使用 Mock（已修复）

- **问题**：`USE_MOCK = env !== 'false'` 缺省为 true，且无 `.env.production`，新环境 `vite build` 后「后端在跑、前端全 Mock」。
- **修复**：新增 `frontend/.env.production`，显式 `VITE_USE_MOCK=false`（单端口部署默认走真实后端；纯 Mock 演示需显式改 true）。

### P2-3 自动刷新从未启用（已修复）

- **问题**：`startAutoRefresh` 从未被调用，`VITE_AUTO_REFRESH_MS` 配置无效，地图数据长期陈旧。
- **修复**：`frontend/src/App.vue` —— 挂载时调用 `store.startAutoRefresh()`（缺省 10 分钟，页面不可见时跳过），卸载时停止。

### P2-4 Mock 逐日日期用 UTC 导致「今天」错一天（已修复）

- **问题**：`toISOString().slice(0,10)` 取 UTC 日期，北京时间 00:00–07:59 之间「今天」标签显示昨天、7 天日期整体错一天。
- **修复**：`backend/src/providers/mockProvider.ts`、`frontend/src/api/mock/index.ts` —— `dateSeed` 与逐日 `fxDate` 均改用**本地日期**（前后端同算法，保持一致）。

### P3-1 趋势图图例「风速」无对应系列（已修复）

- **问题**：`TrendChart` 图例含「风速」但 series 未定义，图例开关无效。
- **修复**：`frontend/src/components/TrendChart.vue` —— 补上风速系列（左轴，默认隐藏，图例可控）。

### P3-2 畸形 JSON 请求体返回 500（已修复）

- **修复**：`backend/src/app.ts` —— 错误处理器识别 body-parser `entity.parse.failed`，按 **400** 返回统一错误结构。

### P3-3 过期位图未释放 / 弹窗应用未卸载（已修复）

- **修复**：`frontend/src/components/MapView.vue` —— 被 `rasterSeq` 判旧的结果 `bitmap.close()`；弹窗关闭（`remove` 事件）时卸载内部 Vue 应用。

### P3-4 前端 Mock 未知城市静默回退北京（已修复）

- **修复**：`frontend/src/api/mock/index.ts` —— `findCity` 对未知 LocationID 直接抛错，与后端 `mockProvider` 行为一致，不再生成「错误城市」的数据。

### P3-5 SPA 回退正则误伤 / index.html 缓存 1 小时（已修复）

- **修复**：`backend/src/app.ts`
  - SPA 回退正则由 `/^\/(?!api\/?).*/` 改为 `/^\/(?!api(?:\/|$)).*/`，`/apixxx` 类路径不再被排除；
  - 静态托管改为 `setHeaders`：html 不缓存，静态资源 `public, max-age=3600`，重新部署后旧 bundle 不再滞留。

### P3-6 页脚恒显示「模拟数据」（已修复）

- **修复**：`frontend/src/App.vue` + `stores/weather.ts` —— 通过 `/api/health` 探测实际数据源，页脚按 `qweather` / `mock` 分别标注；总览失败时页脚直接显示错误原因。

### P3-7 和风实况 `now` 字段非空断言（已修复）

- **修复**：`backend/src/providers/qweatherProvider.ts` —— 业务码正常但 `now` 缺失时抛出可读错误，替代不友好的 TypeError。

---

## 验证结果

| 验证项 | 结果 |
| --- | --- |
| 后端类型校验（`tsc --noEmit`） | ✅ 通过 |
| 前端类型校验（`vue-tsc --noEmit`） | ✅ 通过 |
| 前端生产构建（`vite build`） | ✅ 通过（chunk 体积告警为既有项） |
| 运行时冒烟：`/api/health` | ✅ provider=qweather、355 城 |
| 运行时冒烟：城市搜索（昆山，县级行政区） | ✅ 正确返回 |
| 运行时冒烟：实况接口（location=城市名解析） | ✅ 真实和风数据返回 |
| 运行时冒烟：畸形 JSON 请求体 | ✅ 400（修复前 500） |
| 运行时冒烟：`/api` 未匹配路由 | ✅ 404 JSON |
| 运行时冒烟：force 限流（8 连发） | ✅ 第 7 次起返回 429 |
| 运行时冒烟：`/apix` SPA 回退 | ✅ 200 index.html |
| 运行时冒烟：index.html 缓存头 | ✅ `no-cache` |

## 修改文件清单

**后端（6 处）**
- `backend/src/services/weatherService.ts`（P0-2/P0-3：单飞 + 空结果不缓存）
- `backend/src/utils/rateLimit.ts`（P0-3：新增限流中间件）
- `backend/src/app.ts`（P0-3/P3-2/P3-5：限流接入、JSON 400、SPA 正则、缓存头）
- `backend/src/routes/weather.ts`（P0-3：force 专用限流）
- `backend/src/providers/mockProvider.ts`（P2-4：本地日期）
- `backend/src/providers/qweatherProvider.ts`（P3-7：now 空值保护）

**前端（9 处 + 1 新增）**
- `frontend/src/api/http.ts`（P0-1：不再静默降级；request 支持单请求超时）
- `frontend/src/api/weather.ts`（P1-1 缓解：总览 90s 超时）
- `frontend/src/api/mock/index.ts`（P2-4/P3-4：本地日期、未知城市报错）
- `frontend/src/utils/interpClient.ts`（P2-1：worker 重建 + 渲染超时兜底）
- `frontend/src/components/MapView.vue`（P0-2/P3-3：空数据清理覆盖层、位图释放、弹窗卸载）
- `frontend/src/components/TrendChart.vue`（P3-1：补风速系列）
- `frontend/src/stores/weather.ts`（P3-6：数据源探测 loadHealth）
- `frontend/src/App.vue`（P2-3/P3-6：启用自动刷新、页脚数据源与错误标注）
- `frontend/.env.production`（P2-2：新增，生产缺省走真实后端）

## 未处理项（供后续决策）

- **P1-1（疑似）**：已做 90s 超时缓解；彻底方案需实测后端冷缓存耗时后，评估后端总览整体超时/缓存预热策略。
- **P2-5（疑似）**：`refreshNow` 与 `loadCity` 的写回竞态，触发窗口极小、影响低，建议观察后再决定是否引入版本号比对。
- **提示项**：`counties.json` 无同步脚本（维护漂移风险）；总览与 nowCache 混合新鲜度（设计取舍）。
