/**
 * 城市数据存储：
 * - 从 data/cities.json 加载地级市注册表（由 scripts/sync-cities.mjs
 *   从前端 src/config/cities.ts 同步生成）
 * - 从 data/counties.json 加载县级行政区注册表（县/县级市/市辖区/旗等，
 *   数据来源和风天气官方 LocationList）
 * - 提供关键字检索能力；搜索与详情解析覆盖「地级市 + 全部县级行政区（县/县级市/市辖区/旗）」，
 *   全国实况总览（getOverview）仍只使用地级市，避免上游调用量激增；
 *   地图渲染（点位 + 插值栅格）所需县级行政区值由前端从该观测场插值派生。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import type { CityInfo } from '../types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_FILE = path.resolve(__dirname, '../../data/cities.json')
const COUNTY_FILE = path.resolve(__dirname, '../../data/counties.json')

export interface CityStore {
  /** 地级市注册表（供全国总览着色） */
  all: CityInfo[]
  /** 县级行政区注册表（供搜索候选与详情解析） */
  counties: CityInfo[]
  findById(id: string): CityInfo | undefined
  findByName(name: string): CityInfo | undefined
  search(keyword: string, limit: number): CityInfo[]
}

function loadJson(file: string): CityInfo[] {
  const raw = readFileSync(file, 'utf-8')
  const cities = JSON.parse(raw) as CityInfo[]
  if (!Array.isArray(cities) || cities.length === 0) {
    throw new Error(`城市数据加载失败：${file} 为空或格式错误`)
  }
  return cities
}

const ALL = loadJson(DATA_FILE)
let COUNTIES: CityInfo[] = []
try {
  COUNTIES = loadJson(COUNTY_FILE)
} catch (e) {
  // 县级行政区数据缺失不阻断服务，仅影响搜索覆盖范围
  console.warn(`[cityStore] 县级行政区数据加载失败，仅用地级市：${e instanceof Error ? e.message : e}`)
}

/** 搜索与详情解析所用全量集合（地级市 + 全部县级行政区） */
const SEARCH_ALL = [...ALL, ...COUNTIES]
const BY_ID = new Map<string, CityInfo>(SEARCH_ALL.map((c) => [c.id, c]))

/** 行政后缀：用于「昆山市→昆山」「海淀区→海淀」的归一化匹配（「州」为地名字不单独去后缀） */
const ADMIN_SUFFIX_RE = /(自治州|自治县|自治旗|林区|特区|矿区|新区|地区|市|县|区|旗|盟)$/

function stripAdmin(s: string): string {
  return s.replace(ADMIN_SUFFIX_RE, '')
}

function search(keyword: string, limit: number): CityInfo[] {
  const kw = keyword.trim()
  if (!kw) return []
  const kwNorm = stripAdmin(kw)
  const kwLower = kw.toLowerCase()
  const starts: CityInfo[] = []
  const contains: CityInfo[] = []
  for (const c of SEARCH_ALL) {
    const name = c.name
    const nameLower = name.toLowerCase()
    const nameNorm = stripAdmin(name)
    if (
      nameLower.startsWith(kwLower) ||
      (kwNorm !== '' && nameNorm.startsWith(kwNorm)) ||
      c.adm1.startsWith(kw)
    ) {
      starts.push(c)
    } else if (
      name.includes(kw) ||
      (kwNorm !== '' && nameNorm.includes(kwNorm)) ||
      c.adm1.includes(kw) ||
      c.adm2.includes(kw) ||
      c.id.includes(kw)
    ) {
      contains.push(c)
    }
    if (starts.length >= limit) break
  }
  return [...starts, ...contains].slice(0, limit)
}

export const cityStore: CityStore = {
  all: ALL,
  counties: COUNTIES,
  findById: (id) => BY_ID.get(id),
  findByName: (name) => SEARCH_ALL.find((c) => c.name === name || c.adm2 === name),
  search,
}
