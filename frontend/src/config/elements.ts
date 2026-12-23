/**
 * 气象要素注册表
 * 新增要素时只需在此登记要素的展示信息（名称、单位、颜色、图表类型等），
 * 即可被实况卡片、趋势图等组件统一渲染（见开发文档 §5.5 可扩展性要求）。
 */

export type ElementKey = 'temp' | 'humidity' | 'pressure' | 'wind' | 'precip' | 'vis'

/** 地图要素选择：包含「无」（关闭所有可视化着色） */
export type MapElementKey = ElementKey | 'none'

export interface ElementMeta {
  key: ElementKey
  /** 中文名称 */
  label: string
  /** 单位 */
  unit: string
  /** 图标（Element Plus 图标名，或自定义 emoji） */
  icon: string
  /** 主题色 */
  color: string
  /** 数值小数位 */
  decimals: number
  /** 是否属于「核心要素」卡片展示 */
  inNowCard: boolean
  /** 趋势图归属轴：left / right */
  trendAxis: 'left' | 'right'
  /** 趋势图是否默认展示 */
  trendDefault: boolean
}

export const ELEMENTS: Record<ElementKey, ElementMeta> = {
  temp: {
    key: 'temp',
    label: '温度',
    unit: '℃',
    icon: 'Sunny',
    color: '#f56c6c',
    decimals: 1,
    inNowCard: true,
    trendAxis: 'left',
    trendDefault: true,
  },
  humidity: {
    key: 'humidity',
    label: '相对湿度',
    unit: '%',
    icon: 'MostlyCloudy',
    color: '#409eff',
    decimals: 0,
    inNowCard: true,
    trendAxis: 'right',
    trendDefault: true,
  },
  pressure: {
    key: 'pressure',
    label: '气压',
    unit: 'hPa',
    icon: 'Odometer',
    color: '#e6a23c',
    decimals: 0,
    inNowCard: true,
    trendAxis: 'right',
    trendDefault: true,
  },
  wind: {
    key: 'wind',
    label: '风速',
    unit: 'km/h',
    icon: 'WindPower',
    color: '#67c23a',
    decimals: 1,
    inNowCard: true,
    trendAxis: 'left',
    trendDefault: false,
  },
  precip: {
    key: 'precip',
    label: '降水',
    unit: 'mm',
    icon: 'Drizzling',
    color: '#409eff',
    decimals: 1,
    inNowCard: true,
    trendAxis: 'left',
    trendDefault: false,
  },
  vis: {
    key: 'vis',
    label: '能见度',
    unit: 'km',
    icon: 'View',
    color: '#909399',
    decimals: 1,
    inNowCard: true,
    trendAxis: 'left',
    trendDefault: false,
  },
}

/** 实况卡片展示顺序 */
export const NOW_CARD_ORDER: ElementKey[] = ['temp', 'humidity', 'pressure', 'wind', 'precip', 'vis']
