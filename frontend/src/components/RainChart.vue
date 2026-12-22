<script setup lang="ts">
/**
 * 降水柱状图：未来 24 小时逐时降水量（mm），无降水时段为 0。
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
      const text = props.data.text[p.dataIndex]
      return `${p.axisValue}<br/>降水量：<b>${p.value} mm</b><br/>天气：${text}`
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
    name: 'mm',
    ...baseAxisStyle,
  },
  series: [
    {
      name: '降水量',
      type: 'bar' as const,
      data: props.data.precip,
      barMaxWidth: 14,
      itemStyle: {
        color: SERIES_COLORS.precip,
        borderRadius: [3, 3, 0, 0],
      },
    },
  ],
}))
</script>

<template>
  <BaseChart :option="option" height="260px" />
</template>
