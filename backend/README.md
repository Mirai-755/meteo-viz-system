# 气象要素可视化系统 · 后端

基于 **Express 4 + TypeScript（Node.js ESM）** 的后端服务，为前端提供城市检索与天气数据接口（见开发文档 §8.3 / §10.2：统一响应 `{ code, message, data }`）。

## 功能

- **城市检索**：`GET /api/city/search?q=关键字`，支持城市名 / 省 / 市全名 / LocationID 模糊搜索
- **单城市实况**：`GET /api/weather/now?location={LocationID|城市名}`
- **全国实况总览**：`GET /api/weather/overview`（供地图要素着色，362 城市并发受限批量抓取 + 部分失败容错）
- **逐小时预报**：`GET /api/weather/hourly?location=...`（未来 24 小时）
- **逐日预报**：`GET /api/weather/daily?location=...&days=7`（最多 7 天）
- **健康检查**：`GET /api/health`
- **生产模式静态托管**：`frontend/dist` 存在时自动托管前端构建产物（单端口部署，SPA 回退）

## 数据源

| 模式 | 条件 | 说明 |
| --- | --- | --- |
| **和风天气（JWT 认证）** | 配置 `QW_API_HOST` + `QW_JWT_*` 凭据 | 真实天气数据，通过专属 API Host + Ed25519 签名 JWT 认证（官方推荐方式），字段在后端归一化为内部契约 |
| **内置 Mock** | 凭据未完整配置 | 确定性模拟数据（与前端 Mock 同算法），后端可独立离线演示 |

> JWT 由 Node 内置 crypto 生成（无第三方依赖），有效期 24 小时、到期前 60 秒自动换发，
> 请求遇 401 会强制换发重试一次。上游请求均携带 `Authorization: Bearer <JWT>`，不再使用 API Key。
>
> 注意：`/api/weather/overview` 每次刷新需抓取 362 城，消耗上游配额；服务端已内置
> 10 分钟 TTL 缓存缓解，频繁刷新请留意订阅额度。

## 快速开始

```bash
npm install

# 开发模式（tsx watch，改动自动重启）
npm run dev

# 或构建后运行
npm run build
npm start
```

默认监听 `http://localhost:3000`，前端 Vite 已配置 `/api` 代理到该端口。

### 配置和风天气 JWT 认证

1. 在和风控制台为项目创建 **JWT 凭据**（上传 Ed25519 公钥），得到凭据 ID（kid）
2. 在控制台 → 设置 中查看你的 **API Host** 与开发者 ID（iss）
3. 复制环境变量：`cp .env.example .env`，填入 `QW_API_HOST`、`QW_JWT_PRIVATE_KEY_PATH`（私钥路径）、`QW_JWT_KID`、`QW_JWT_ISS`、`QW_JWT_SUB`
4. 重启服务，`GET /api/health` 中 `provider` 变为 `qweather`

## 与前端对接

1. 后端启动在 `http://localhost:3000`
2. 前端 `cp .env.example .env.local`，设置 `VITE_USE_MOCK=false`，启动 `npm run dev`
3. 生产模式：`cd frontend && npm run build`，然后启动后端（`STATIC_DIR=../frontend/dist` 默认开启），
   直接访问 `http://localhost:3000` 即可获得完整前后端一体服务

## 目录结构

```
backend/
├── data/cities.json            # 城市库（由 frontend/src/config/cities.ts 同步生成）
├── scripts/sync-cities.mjs     # 城市数据同步脚本（npm run sync:cities）
└── src/
    ├── server.ts               # 服务入口（监听、缓存清扫、优雅停机）
    ├── app.ts                  # Express 组装（路由/中间件/静态托管/错误处理）
    ├── config.ts               # 环境配置
    ├── types.ts                # 数据模型（与前端 types/weather.ts 对齐）
    ├── data/cityStore.ts       # 城市加载与检索
    ├── providers/              # 数据源适配器（qweather / mock，可插拔扩展）
    ├── services/weatherService.ts  # 编排：缓存、降级、总览批量抓取
    ├── routes/                 # /api/city、/api/weather 路由
    └── utils/                  # 统一响应、TTL 缓存等
```
