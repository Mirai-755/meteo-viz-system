# 气象要素可视化系统 · 前端

基于 **Vue 3 + Vite + TypeScript + Element Plus + ECharts 5 + Pinia + Axios** 的单页应用，实现气象要素的多视图可视化（见开发文档 §4 功能需求 F1–F8）。

## 功能

- **城市查询（F1）**：关键字防抖搜索、候选列表键盘可选、默认城市自动加载
- **实况展示（F2）**：温度/体感/天气现象/湿度/气压/风速风向/降水/能见度卡片
- **多要素趋势（F3）**：未来 24 小时温度/湿度/气压/风速多轴折线，图例开关 + dataZoom 缩放
- **天气预报（F4）**：逐小时横向列表 + 7 天逐日列表（温度区间条）
- **降水与风况（F5）**：逐时降水柱状图 + 风速折线（节点标注风向）
- **状态与刷新（F6/F7）**：骨架屏、错误提示与重试、10 分钟自动刷新 + 手动刷新
- **收藏与对比（F8）**：城市收藏（localStorage）+ 双城核心要素并排对比

## 快速开始

```bash
npm install
npm run dev        # 启动开发服务器（默认 http://localhost:5173）
```

默认处于 **Mock 演示模式**（`VITE_USE_MOCK=true`），无需后端即可完整体验。

## 与后端联调

1. 复制环境变量：`cp .env.example .env.local`
2. 设置 `VITE_USE_MOCK=false`
3. 启动后端服务（Express，默认 `http://localhost:3000`），Vite 已配置 `/api` 代理转发

接口约定见开发文档 §8.3 / §10.2：统一响应 `{ code, message, data }`。

## 目录结构

```
src/
├── api/            # 服务层：axios 封装、城市/天气接口、Mock 降级
│   └── mock/       # 内置模拟数据（后端不可用时自动降级）
├── components/     # 搜索栏、实况卡片、图表、预报、对比等组件
├── config/         # 要素注册表、ECharts 主题
├── stores/         # Pinia 状态管理
├── types/          # 数据模型类型定义
└── utils/          # 格式化等工具函数
```

## 构建

```bash
npm run build       # 类型检查 + 产物打包到 dist/
npm run preview     # 预览构建产物
```
