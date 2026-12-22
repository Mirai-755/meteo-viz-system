/**
 * 城市数据存储：从 data/cities.json 加载（由 scripts/sync-cities.mjs
 * 从前端 src/config/cities.ts 同步生成，保证前后端城市注册表一致），
 * 提供关键字检索能力。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import type { CityInfo } from '../types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_FILE = path.resolve(__dirname, '../../data/cities.json')

export interface CityStore {
  all: CityInfo[]
  findById(id: string): CityInfo | undefined
  findByName(name: string): CityInfo | undefined
  search(keyword: string, limit: number): CityInfo[]
}

function load(): CityInfo[] {
  const raw = readFileSync(DATA_FILE, 'utf-8')
  const cities = JSON.parse(raw) as CityInfo[]
  if (!Array.isArray(cities) || cities.length === 0) {
    throw new Error(`城市数据加载失败：${DATA_FILE} 为空或格式错误`)
  }
  return cities
}

const ALL = load()
const BY_ID = new Map<string, CityInfo>(ALL.map((c) => [c.id, c]))

function search(keyword: string, limit: number): CityInfo[] {
  const kw = keyword.trim().toLowerCase()
  if (!kw) return []
  const starts: CityInfo[] = []
  const contains: CityInfo[] = []
  for (const c of ALL) {
    const name = c.name.toLowerCase()
    const adm1 = c.adm1.toLowerCase()
    const adm2 = c.adm2.toLowerCase()
    if (name.startsWith(kw) || adm1.startsWith(kw)) {
      starts.push(c)
    } else if (name.includes(kw) || adm1.includes(kw) || adm2.includes(kw) || c.id.includes(kw)) {
      contains.push(c)
    }
    if (starts.length >= limit) break
  }
  const merged = [...starts, ...contains]
  return merged.slice(0, limit)
}

export const cityStore: CityStore = {
  all: ALL,
  findById: (id) => BY_ID.get(id),
  findByName: (name) => ALL.find((c) => c.name === name || c.adm2 === name),
  search,
}
