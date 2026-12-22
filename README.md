# 气象要素可视化系统

基于 Web 的全国气象要素可视化系统：以全屏中国地图为主界面，支持多要素插值着色、城市/县级市查询与详细天气预报。

## 功能特性

- **全屏地图**：高德路网底图 + 中国省级边界，按要素对全国 355 个地级市观测做插值着色，附色标图例
- **要素切换**：温度、湿度、气压、风速、降水、能见度
- **城市查询**：覆盖 355 个地级市与 2845 个县级行政区，支持模糊搜索与详情解析
- **地图交互**：地级市与县级市点位按缩放级别分级展示，点击弹出天气标签，可展开详细预报面板
- **详细预报**：实况卡片、24 小时多要素趋势、逐小时预报、7 天逐日预报、逐时降水与风速风向图
- **天气图标**：自绘 SVG 图标，晴天按当地日出日落时间区分白天/夜晚
- **数据源**：和风天气（JWT 认证）与内置 Mock 数据自动切换；服务端 TTL 缓存，手动刷新可强制拉取
- **一体化部署**：生产模式下由后端直接托管前端构建产物，单端口访问

## 技术栈

| 端 | 技术 |
| --- | --- |
| 前端 | Vue 3、Vite、TypeScript、Pinia、Element Plus、ECharts、Leaflet |
| 后端 | Node.js、Express 4、TypeScript（ESM） |
| 数据 | 和风天气 Web API v7（Ed25519 JWT 认证） |

## 项目结构

```
meteo-viz-system/
├── frontend/                 # 前端 SPA
│   ├── public/               # china.json 省级边界等静态资源
│   └── src/
│       ├── api/              # 接口封装与 Mock 数据
│       ├── components/       # 地图、弹窗、实况/预报面板、图表
│       ├── config/           # 要素、城市/县级市、地图样式配置
│       ├── stores/           # Pinia 状态
│       └── utils/            # 插值、Worker、天气图标映射等
├── backend/                  # 后端服务
│   ├── data/                 # cities.json、counties.json
│   ├── scripts/              # 城市数据同步脚本
│   └── src/                  # 路由、服务、数据源适配器（和风 / Mock）
├── start-all.bat             # Windows 一键启动脚本
└── README.md
```

## 快速开始

环境要求：Node.js >= 18.18。

### 1. 启动后端

```bash
cd backend
npm install
cp .env.example .env   # 可选：填入和风天气 JWT 凭据；留空则使用内置 Mock 数据
npm run dev            # http://localhost:3000
```

### 2. 启动前端

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev            # http://localhost:5173
```

前端默认 `VITE_USE_MOCK=true`，不启动后端也可独立演示；联调真实后端时在 `frontend/.env.local` 中设置 `VITE_USE_MOCK=false`。Windows 下也可直接双击 `start-all.bat` 启动前后端。

### 生产模式（单端口）

```bash
cd frontend && npm run build
cd ../backend && npm run build && npm start
```

后端默认托管 `../frontend/dist`，访问 `http://localhost:3000` 即可。

## 配置说明

后端通过 `backend/.env` 配置和风天气 JWT 认证（全部填写后自动启用真实数据）：

| 变量 | 说明 |
| --- | --- |
| `QW_API_HOST` | 专属 API Host，如 `https://xxx.re.qweatherapi.com` |
| `QW_JWT_PRIVATE_KEY_PATH` | Ed25519 私钥文件路径 |
| `QW_JWT_KID` / `QW_JWT_ISS` / `QW_JWT_SUB` | 凭据 ID / 开发者 ID / 项目 ID |

`PORT`、缓存 TTL、总览并发数、`STATIC_DIR` 等见 `backend/.env.example`。前端环境变量见 `frontend/.env.example`。

> `.env`、`.env.local` 与私钥均已加入 `.gitignore`，请勿提交到仓库。

## 接口一览

统一响应格式：`{ code, message, data }`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查（含当前数据源） |
| GET | `/api/city/search?q=关键词` | 城市/县级市搜索 |
| GET | `/api/weather/now?location=...` | 单城市实况 |
| GET | `/api/weather/overview` | 全国实况总览（地图着色） |
| GET | `/api/weather/hourly?location=...` | 未来 24 小时逐小时预报 |
| GET | `/api/weather/daily?location=...&days=7` | 逐日预报（最多 7 天） |

天气接口均支持 `force=1` 绕过服务端缓存。

## 数据说明

- `frontend/src/config/cities.ts` 为地级市数据源，`backend/data/cities.json` 由 `cd backend && npm run sync:cities` 生成
- `frontend/src/config/counties.ts` 与 `backend/data/counties.json` 为同源的县级行政区数据
- 地图着色使用地级市观测，县级市数据由地级市观测场插值派生，不额外消耗上游配额

## 许可证

[Apache-2.0](./LICENSE)
