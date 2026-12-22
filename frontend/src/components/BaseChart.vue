<script setup lang="ts">
/**
 * 通用 ECharts 容器：接收 option，自动处理初始化、更新与自适应缩放。
 * 通过 ready 事件向外暴露 ECharts 实例，便于父组件绑定交互事件。
 */
import * as echarts from 'echarts'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    option: echarts.EChartsOption
    height?: string
  }>(),
  { height: '300px' },
)

const emit = defineEmits<{
  (e: 'ready', chart: echarts.ECharts): void
}>()

const chartEl = ref<HTMLDivElement>()
let chart: echarts.ECharts | null = null
let observer: ResizeObserver | null = null

function render() {
  if (chart) chart.setOption(props.option, { notMerge: true })
}

onMounted(() => {
  if (!chartEl.value) return
  chart = echarts.init(chartEl.value)
  render()
  emit('ready', chart)
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(chartEl.value)
})

watch(() => props.option, render, { deep: true })

onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div ref="chartEl" :style="{ width: '100%', height }" />
</template>
