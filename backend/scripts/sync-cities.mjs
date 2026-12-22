#!/usr/bin/env node
/**
 * 城市数据同步脚本：
 * 解析 frontend/src/config/cities.ts 的 CITIES 注册表，
 * 生成 backend/data/cities.json，保证前后端城市库一致（单一事实来源）。
 *
 * 用法：npm run sync:cities
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.resolve(__dirname, '../../frontend/src/config/cities.ts')
const OUT_DIR = path.resolve(__dirname, '../data')
const OUT = path.join(OUT_DIR, 'cities.json')

const raw = readFileSync(SRC, 'utf-8')

// 匹配形如：
// { id: '101020100', name: '上海', adm1: '上海市', adm2: '上海市', lat: 31.2317, lon: 121.4726 }
const OBJ_RE = /\{\s*id:\s*'(\d+)',\s*name:\s*'([^']+)',\s*adm1:\s*'([^']+)',\s*adm2:\s*'([^']+)',\s*lat:\s*([\d.]+),\s*lon:\s*([\d.]+)\s*\}/g

const cities = []
let match
while ((match = OBJ_RE.exec(raw)) !== null) {
  cities.push({
    id: match[1],
    name: match[2],
    adm1: match[3],
    adm2: match[4],
    lat: Number(match[5]),
    lon: Number(match[6]),
  })
}

if (cities.length === 0) {
  console.error('[sync-cities] 未能从 cities.ts 解析出任何城市，请检查文件格式')
  process.exit(1)
}

// 去重校验
const ids = new Set(cities.map((c) => c.id))
if (ids.size !== cities.length) {
  console.warn(`[sync-cities] 警告：存在 ${cities.length - ids.size} 个重复 LocationID`)
}

mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(OUT, JSON.stringify(cities, null, 2) + '\n', 'utf-8')
console.log(`[sync-cities] 已生成 ${OUT}，共 ${cities.length} 个城市`)
