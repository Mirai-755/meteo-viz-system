<script setup lang="ts">
/**
 * 多要素趋势图：未来 24 小时温度（左轴）、湿度（右轴）、气压（右轴）、风速（左轴，默认隐藏）。
 * 支持图例开关、dataZoom 缩放、悬浮联动提示；全部系列隐藏时给出提示。
 */
import { computed, ref } from 'vue'
import type { ECharts } from 'echarts'
import BaseChart from './BaseChart.vue'
import { SERIES_COLORS, baseAxisStyle, baseTooltip } from '@/config/theme'
import type { TrendSeries } from '@/types/weather'

const props = defineProps<{ data: TrendSeries }>()

const allHidden = ref(false)

function onReady(chart: ECharts) {
  chart.on('legendselectchanged', (params: any) => {
    allHidden.value = Object.values(params.selected).every((v) => !v)
  })
}

const option = computed(() => ({
  tooltip: {
    ...baseTooltip,
    trigger: 'axis' as const,
    axisPointer: { type: 'cross' as const },
  },
  legend: {
    data: ['温度', '湿度', '气压', '风速'],
    selected: { 温度: true, 湿度: true, 气压: true, 风速: false },
    top: 0,
  },
  grid: { left: 48, right: 52, top: 40, bottom: 48 },
  xAxis: {
    type: 'category' as const,
    data: props.data.times,
    boundaryGap: false,
    ...baseAxisStyle,
  },
  yAxis: [
    {
      type: 'value' as const,
      name: '温度/℃',
      axisLabel: { color: SERIES_COLORS.temp, fontSize: 11 },
      splitLine: { lineStyle: { color: '#f0f2f5' } },
    },
    {
      type: 'value' as const,
      name: '湿度% · 气压hPa',
      axisLabel: { color: '#909399', fontSize: 11 },
      splitLine: { show: false },
    },
  ],
  dataZoom: [
    { type: 'inside' as const },
    { type: 'slider' as const, height: 16, bottom: 6 },
  ],
  series: [
    {
      name: '温度',
      type: 'line' as const,
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      yAxisIndex: 0,
      data: props.data.temp,
      itemStyle: { color: SERIES_COLORS.temp },
      lineStyle: { width: 2 },
    },
    {
      name: '湿度',
      type: 'line' as const,
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      yAxisIndex: 1,
      data: props.data.humidity,
      itemStyle: { color: SERIES_COLORS.humidity },
    },
    {
      name: '气压',
      type: 'line' as const,
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      yAxisIndex: 1,
      data: props.data.pressure,
      itemStyle: { color: SERIES_COLORS.pressure },
    },
    {
      // 图例中已有「风速」但此前缺失对应系列导致勾选无效；补上（默认隐藏，图例开关控制）
      name: '风速',
      type: 'line' as const,
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      yAxisIndex: 0,
      data: props.data.wind,
      itemStyle: { color: SERIES_COLORS.wind },
    },
  ],
}))
</script>

<template>
  <div class="trend-chart">
    <BaseChart :option="option" height="320px" @ready="onReady" />
    <div v-if="allHidden" class="chart-empty-hint">请至少选择一个要素</div>
  </div>
</template>

<style scoped>
.trend-chart {
  position: relative;
}
.chart-empty-hint {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: var(--text-secondary);
  font-size: 13px;
}
</style>
