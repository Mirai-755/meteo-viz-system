/**
 * 地图要素着色配置
 * 定义顶部要素选择条可切换的要素、各自的取值函数与可视化色带（低 -> 高）。
 * 颜色参考 MSN 天气等主流气象地图的渐变风格；色带已加密到 10+ 个停靠点，
 * 配合渲染层的 Bayer 抖动，避免 8-bit 上色时出现 banding（色带断层）。
 */
import type { WeatherNow } from '@/types/weather'
import type { ElementKey, MapElementKey } from './elements'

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
  /** 图例显示固定上下界 [min, max]（可选）：仅固定图例的标注数字，不影响色带映射；
   *  色带仍按数据动态压缩（auto-range，与温度一致）。缺省时图例显示实际数据区间。 */
  legendDomain?: [number, number]
}

export const MAP_ELEMENTS: MapElement[] = [
  {
    key: 'temp',
    label: '温度',
    unit: '℃',
    icon: 'Sunny',
    decimals: 0,
    colors: [
      '#DAA7CF', '#892E70', '#6E1098', '#7E429C', '#2A297B', '#2D54A3', '#1D67A3',
      '#488ABB', '#2C8A6F', '#779E44', '#D2B537', '#E16D24', '#96280D', '#460F01',
    ],
    get: (n) => n.tempC,
  },
  {
    key: 'humidity',
    label: '湿度',
    unit: '%',
    icon: 'MostlyCloudy',
    decimals: 0,
    colors: [
      '#f8fafc', '#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa',
      '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a', '#172554',
    ],
    get: (n) => n.humidityPct,
    legendDomain: [0, 100],
  },
  {
    key: 'pressure',
    label: '气压',
    unit: 'hPa',
    icon: 'Odometer',
    decimals: 0,
    colors: [
      '#ede9fe', '#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed',
      '#6d28d9', '#5b21b6', '#4c1d95', '#3b0764', '#2e1065', '#1e1b4b',
    ],
    get: (n) => n.pressureHpa,
  },
  {
    key: 'wind',
    label: '风速',
    unit: 'km/h',
    icon: 'WindPower',
    decimals: 0,
    colors: [
      '#ecfdf5', '#d1fae5', '#a7f3d0', '#6ee7b7', '#4ade80', '#22c55e',
      '#16a34a', '#84cc16', '#facc15', '#fbbf24', '#f97316', '#fb923c',
    ],
    get: (n) => n.windSpeedKmh,
  },
  {
    key: 'precip',
    label: '降水',
    unit: 'mm',
    icon: 'Drizzling',
    decimals: 1,
    colors: [
      '#f8fafc', '#e0f2fe', '#bae6fd', '#7dd3fc', '#38bdf8', '#0ea5e9',
      '#0284c7', '#0369a1', '#075985', '#0c4a6e', '#082f49', '#0a1f2e',
    ],
    get: (n) => n.precipMm,
  },
  {
    key: 'vis',
    label: '能见度',
    unit: 'km',
    icon: 'View',
    decimals: 0,
    colors: [
      '#f3f4f6', '#e5e7eb', '#d1d5db', '#cbd5e1', '#9ca3af',
      '#6b7280', '#4b5563', '#374151', '#1f2937', '#111827',
    ],
    get: (n) => n.visKm,
  },
]

/** 按 key 查找地图要素配置；key 为 'none' 时返回 null（关闭可视化） */
export function mapElementOf(key: MapElementKey): MapElement | null {
  if (key === 'none') return null
  return MAP_ELEMENTS.find((e) => e.key === key) ?? MAP_ELEMENTS[0]
}
