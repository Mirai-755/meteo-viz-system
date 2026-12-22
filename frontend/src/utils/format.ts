/**
 * 通用格式化工具
 */

/** 缺测 / 异常值占位符 */
export const MISSING = '—'

/** 判断数值是否缺失（null / undefined / NaN / 越界） */
export function isMissing(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'number' && (Number.isNaN(v) || !Number.isFinite(v)))
}

/** 数值格式化：保留指定小数位，缺失返回占位符 */
export function fmtNumber(v: number | null | undefined, decimals = 1): string {
  if (isMissing(v)) return MISSING
  return (v as number).toFixed(decimals)
}

/** 带单位数值，如 "8.0 ℃" / "62 %"；缺失返回 "—" */
export function fmtWithUnit(v: number | null | undefined, unit: string, decimals = 1): string {
  if (isMissing(v)) return MISSING
  return `${(v as number).toFixed(decimals)} ${unit}`
}

/** ISO 8601 时间 -> 本地 "MM-DD HH:mm" */
export function fmtShortTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** ISO 8601 时间 -> "HH:mm" */
export function fmtHour(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 日期字符串 -> "MM月DD日 周X" */
export function fmtDateLabel(dateStr: string): string {
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr
  const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]
  return `${d.getMonth() + 1}月${d.getDate()}日 周${week}`
}

/** 判断日期是否为今天 */
export function isToday(dateStr: string): boolean {
  const d = new Date(dateStr)
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

/** 风速换算：km/h -> m/s（1 km/h ≈ 0.2778 m/s） */
export function kmh2ms(kmh: number): number {
  return Math.round(kmh * 0.2778 * 10) / 10
}

/** 解析默认刷新间隔（毫秒），非法值回退到 10 分钟 */
export function resolveRefreshMs(raw?: string | number): number {
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : 600000
}
