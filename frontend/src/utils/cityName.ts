/**
 * 城市名称辅助：行政后缀归一化与搜索建议标签。
 * 供 mock 搜索、后端搜索与搜索框建议标签共用同一套后缀规则，
 * 保证「昆山市」「海淀区」等带后缀查询也能命中短名城市。
 */
import type { CityInfo } from '@/types/weather'

/** 行政后缀（自治州/自治县等需排在单字后缀之前，保证整体匹配；「州」为地名字不单独去后缀） */
const ADMIN_SUFFIX_RE = /(自治州|自治县|自治旗|林区|特区|矿区|新区|地区|市|县|区|旗|盟)$/

/** 去掉行政后缀：昆山市→昆山、海淀区→海淀、宾县→宾 */
export function stripAdminSuffix(s: string): string {
  return s.replace(ADMIN_SUFFIX_RE, '')
}

/**
 * 搜索建议标签：
 * - 地级市（name 与 adm2 同名）→ 「名称 · 省」，如「苏州 · 江苏省」
 * - 县级市/区县 → 「名称 · 所属地级市」，如「昆山 · 苏州市」「海淀 · 北京市」
 */
export function cityLabel(c: CityInfo): string {
  const isPrefecture = stripAdminSuffix(c.name) === stripAdminSuffix(c.adm2)
  return isPrefecture ? `${c.name} · ${c.adm1}` : `${c.name} · ${c.adm2}`
}
