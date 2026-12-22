/**
 * ECharts 主题配置
 * 颜色、字号与坐标轴样式统一在此维护，图表组件共用（见开发文档 §11.3）。
 */

/** 系列配色（温度/湿度/气压/风速/降水） */
export const SERIES_COLORS = {
  temp: '#f56c6c',
  humidity: '#409eff',
  pressure: '#e6a23c',
  wind: '#67c23a',
  precip: '#409eff',
} as const

export const AXIS_LABEL_COLOR = '#909399'
export const AXIS_LINE_COLOR = '#e4e7ed'
export const SPLIT_LINE_COLOR = '#ebeef5'
export const TOOLTIP_BG = 'rgba(255, 255, 255, 0.96)'
export const TOOLTIP_BORDER = '#e4e7ed'

/** 通用坐标轴样式 */
export const baseAxisStyle = {
  axisLine: { lineStyle: { color: AXIS_LINE_COLOR } },
  axisTick: { show: false },
  axisLabel: { color: AXIS_LABEL_COLOR, fontSize: 11 },
  splitLine: { lineStyle: { color: SPLIT_LINE_COLOR } },
}

/** 通用 tooltip 样式 */
export const baseTooltip = {
  trigger: 'axis' as const,
  backgroundColor: TOOLTIP_BG,
  borderColor: TOOLTIP_BORDER,
  borderWidth: 1,
  textStyle: { color: '#303133', fontSize: 12 },
  extraCssText: 'box-shadow: 0 2px 12px rgba(0,0,0,0.08); border-radius: 6px;',
}
