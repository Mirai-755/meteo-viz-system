/**
 * 地图要素着色配置
 * 定义顶部要素选择条可切换的要素、各自的取值函数与可视化色带（低 -> 高）。
 * 颜色参考 MSN 天气等主流气象地图的渐变风格。
 */
import type { WeatherNow } from '@/types/weather'
import type { ElementKey } from './elements'

export interface MapElement {
  key: ElementKey
  /** 中文名（选择条按钮文案） */
  label: string
  /** 单位 */
  unit: string
  /** Element Plus 图标名 */
  icon: string
  /** 数值小数位 */
  decimals: number
  /** 色带（低值 -> 高值） */
  colors: string[]
  /** 从实况取值 */
  get: (now: WeatherNow) => number
}

export const MAP_ELEMENTS: MapElement[] = [
  {
    key: 'temp',
    label: '温度',
    unit: '℃',
    icon: 'Sunny',
    decimals: 0,
    colors: ['#4c6ef5', '#3b82f6', '#22d3ee', '#a3e635', '#fbbf24', '#f97316', '#ef4444'],
    get: (n) => n.tempC,
  },
  {
    key: 'humidity',
    label: '湿度',
    unit: '%',
    icon: 'MostlyCloudy',
    decimals: 0,
    colors: ['#f1f5f9', '#bfdbfe', '#60a5fa', '#2563eb', '#1e40af', '#172554'],
    get: (n) => n.humidityPct,
  },
  {
    key: 'pressure',
    label: '气压',
    unit: 'hPa',
    icon: 'Odometer',
    decimals: 0,
    colors: ['#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#6d28d9', '#4c1d95'],
    get: (n) => n.pressureHpa,
  },
  {
    key: 'wind',
    label: '风速',
    unit: 'km/h',
    icon: 'WindPower',
    decimals: 0,
    colors: ['#d1fae5', '#a7f3d0', '#4ade80', '#22c55e', '#facc15', '#fb923c'],
    get: (n) => n.windSpeedKmh,
  },
  {
    key: 'precip',
    label: '降水',
    unit: 'mm',
    icon: 'Drizzling',
    decimals: 1,
    colors: ['#f1f5f9', '#bae6fd', '#7dd3fc', '#38bdf8', '#0284c7', '#075985'],
    get: (n) => n.precipMm,
  },
  {
    key: 'vis',
    label: '能见度',
    unit: 'km',
    icon: 'View',
    decimals: 0,
    colors: ['#e5e7eb', '#d1d5db', '#9ca3af', '#6b7280', '#374151'],
    get: (n) => n.visKm,
  },
]

/** 按 key 查找地图要素配置 */
export function mapElementOf(key: ElementKey): MapElement {
  return MAP_ELEMENTS.find((e) => e.key === key) ?? MAP_ELEMENTS[0]
}
