<script setup lang="ts">
/**
 * 风况图：未来 24 小时风速折线，节点每 4 小时标注一次风向，悬浮显示风向风力。
 */
import { computed } from 'vue'
import BaseChart from './BaseChart.vue'
import { SERIES_COLORS, baseAxisStyle, baseTooltip } from '@/config/theme'
import type { TrendSeries } from '@/types/weather'

const props = defineProps<{ data: TrendSeries }>()

const option = computed(() => ({
  tooltip: {
    ...baseTooltip,
    formatter: (params: any) => {
      const p = params[0]
      const dir = props.data.windDir[p.dataIndex]
      return `${p.axisValue}<br/>风速：<b>${p.value} km/h</b><br/>风向：${dir}`
    },
  },
  grid: { left: 44, right: 16, top: 24, bottom: 32 },
  xAxis: {
    type: 'category' as const,
    data: props.data.times,
    ...baseAxisStyle,
  },
  yAxis: {
    type: 'value' as const,
    name: 'km/h',
    ...baseAxisStyle,
  },
  series: [
    {
      name: '风速',
      type: 'line' as const,
      smooth: true,
      data: props.data.wind,
      itemStyle: { color: SERIES_COLORS.wind },
      lineStyle: { width: 2 },
      areaStyle: {
        color: {
          type: 'linear' as const,
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(103, 194, 58, 0.25)' },
            { offset: 1, color: 'rgba(103, 194, 58, 0.02)' },
          ],
        },
      },
      label: {
        show: true,
        position: 'bottom' as const,
        fontSize: 10,
        color: '#909399',
        formatter: (p: { dataIndex: number }) =>
          p.dataIndex % 4 === 0 ? props.data.windDir[p.dataIndex] : '',
      },
    },
  ],
}))
</script>

<template>
  <BaseChart :option="option" height="260px" />
</template>
