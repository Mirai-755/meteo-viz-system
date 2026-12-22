<script setup lang="ts">
/**
 * 全屏中国地图主视图：
 * - 省级行政区按所选气象要素着色（choropleth，geo + map(geoIndex)）
 * - 城市点位带「名称 + 数值」标签，点击回调查询天气
 * - 底部右侧 visualMap 色标图例，支持滚轮/拖拽缩放平移与右下角缩放按钮
 * 使用合规的中国省级边界 GeoJSON（含台湾、香港、澳门与南海诸岛）。
 */
import * as echarts from 'echarts'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useWeatherStore } from '@/stores/weather'
import { CITIES } from '@/config/cities'
import { mapElementOf } from '@/config/mapVisual'
import type { MapElement } from '@/config/mapVisual'
import type { ElementKey } from '@/config/elements'
import type { CityInfo, WeatherNowMap } from '@/types/weather'

const props = defineProps<{
  element: ElementKey
  overview: WeatherNowMap
}>()

const emit = defineEmits<{
  (e: 'city-click', city: CityInfo): void
}>()

const store = useWeatherStore()

const chartEl = ref<HTMLDivElement>()
const loadingGeo = ref(true)
const geoReady = ref(false)

let chart: echarts.ECharts | null = null
let observer: ResizeObserver | null = null
let provinceNames: string[] = []
let curZoom = 1.0

async function loadGeo() {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}china.json`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const geo = await res.json()
    provinceNames = (geo.features ?? []).map((f: any) => f.properties?.name).filter(Boolean)
    echarts.registerMap('china', geo)
    geoReady.value = true
  } catch {
    geoReady.value = false
  } finally {
    loadingGeo.value = false
  }
}

/** 省级行政区 -> 省会城市（取该省首个注册城市，即省会） */
function provinceToCity(name: string): CityInfo | undefined {
  return CITIES.find((c) => c.adm1 === name)
}

/** 计算数值区间（动态，含少量 padding，保证色带充分展开） */
function computeRange(values: number[]): { min: number; max: number } {
  if (!values.length) return { min: 0, max: 1 }
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) return { min: min - 1, max: max + 1 }
  const pad = (max - min) * 0.1
  min = Math.floor(min - pad)
  max = Math.ceil(max + pad)
  return { min, max }
}

const el = computed<MapElement>(() => mapElementOf(props.element))

/** 省级着色数据 */
function provinceData(el: MapElement, overview: WeatherNowMap) {
  return provinceNames
    .map((name) => {
      const city = provinceToCity(name)
      if (!city || !overview[city.id]) return { name, value: null }
      return { name, value: el.get(overview[city.id]) }
    })
    .filter((d) => d.value !== null)
    .map((d) => ({ name: d.name, value: d.value as number }))
}

/** 城市点位数据（含数值，供标签/悬浮展示） */
function cityPoints(el: MapElement, overview: WeatherNowMap) {
  const selectedId = store.city.id
  return CITIES.map((c) => {
    const now = overview[c.id]
    const val = now ? el.get(now) : null
    const isSel = c.id === selectedId
    return {
      name: c.name,
      value: [c.lon, c.lat, c.id],
      _val: val,
      symbolSize: isSel ? 14 : 8,
      itemStyle: {
        color: '#ffffff',
        borderColor: isSel ? '#ef4444' : '#475569',
        borderWidth: isSel ? 2.5 : 1.2,
      },
    }
  })
}

function buildOption(): echarts.EChartsOption {
  const e = el.value
  const data = provinceData(e, props.overview)
  const range = computeRange(data.map((d) => d.value))

  return {
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(255,255,255,0.96)',
      borderColor: '#e4e7ed',
      textStyle: { color: '#303133', fontSize: 12 },
      formatter: (params: any) => {
        if (params.seriesType === 'scatter') {
          const d = params.data
          if (d && d._val != null) {
            return `${d.name}<br/>${e.label}：<b>${d._val.toFixed(e.decimals)} ${e.unit}</b><br/><span style="color:#409eff">点击查看天气</span>`
          }
          return d?.name ?? ''
        }
        if (params.seriesType === 'map') {
          const city = provinceToCity(params.name)
          const suffix = city ? `<br/><span style="color:#409eff">点击查看天气</span>` : ''
          return `${params.name}<br/>${e.label}：<b>${params.value} ${e.unit}</b>${suffix}`
        }
        return params.name
      },
    },
    visualMap: {
      type: 'continuous',
      min: range.min,
      max: range.max,
      seriesIndex: 0,
      calculable: true,
      inRange: { color: e.colors },
      text: [`${range.max}${e.unit}`, `${range.min}${e.unit}`],
      textStyle: { color: '#475569', fontSize: 11 },
      right: 18,
      bottom: 48,
      orient: 'vertical',
      itemWidth: 12,
      itemHeight: 120,
    },
    geo: {
      map: 'china',
      roam: true,
      zoom: curZoom,
      center: [104, 36],
      scaleLimit: { min: 0.6, max: 10 },
      label: { show: false },
      itemStyle: {
        areaColor: '#eef2f6',
        borderColor: '#ffffff',
        borderWidth: 0.6,
      },
      emphasis: {
        label: { show: false },
        itemStyle: { areaColor: '#cbd5e1' },
      },
      silent: false,
    },
    series: [
      {
        name: '要素',
        type: 'map',
        geoIndex: 0,
        map: 'china',
        data,
        itemStyle: {
          areaColor: '#eef2f6',
          borderColor: '#ffffff',
          borderWidth: 0.6,
        },
        emphasis: {
          itemStyle: { areaColor: '#cbd5e1' },
        },
        zlevel: 1,
      },
      {
        id: 'city',
        name: '城市',
        type: 'scatter',
        coordinateSystem: 'geo',
        data: cityPoints(e, props.overview),
        label: {
          show: true,
          formatter: (p: any) => {
            const d = p.data
            if (d && d._val != null) return `${d.name} ${d._val.toFixed(e.decimals)}${e.unit}`
            return d?.name ?? ''
          },
          position: 'right',
          fontSize: 10,
          fontWeight: 500,
          color: '#1f2937',
          textBorderColor: 'rgba(255,255,255,0.9)',
          textBorderWidth: 2,
        },
        labelLayout: { hideOverlap: true },
        emphasis: {
          scale: 1.5,
          label: { show: true, fontWeight: 700 },
        },
        zlevel: 3,
      },
    ],
  }
}

function handleClick(params: any) {
  if (params.seriesType === 'scatter') {
    const v = params.value as unknown[]
    const id = v?.[2] as string
    const city = CITIES.find((c) => c.id === id)
    if (city) emit('city-click', city)
  } else if (params.seriesType === 'map') {
    const city = provinceToCity(params.name)
    if (city) emit('city-click', city)
  }
}

function render() {
  if (chart && geoReady.value) chart.setOption(buildOption(), { notMerge: true })
}

function zoomBy(factor: number) {
  if (!chart) return
  curZoom = Math.min(10, Math.max(0.6, curZoom * factor))
  chart.dispatchAction({ type: 'geoRoam', componentType: 'geo', geoIndex: 0, zoom: curZoom } as any)
}

function resetView() {
  if (!chart) return
  curZoom = 1.0
  chart.dispatchAction({
    type: 'geoRoam',
    componentType: 'geo',
    geoIndex: 0,
    zoom: 1.0,
    center: [104, 36],
  } as any)
}

onMounted(async () => {
  await loadGeo()
  if (!chartEl.value || !geoReady.value) return
  chart = echarts.init(chartEl.value)
  chart.setOption(buildOption())
  chart.on('click', handleClick)
  chart.on('georoam', (e: any) => {
    if (e.zoom) curZoom = e.zoom
  })
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(chartEl.value)
})

// 要素切换或总览加载完成后重绘
watch([() => props.element, () => props.overview], render, { deep: true })

// 选中城市变化仅更新点位高亮，保留缩放/平移状态
watch(
  () => store.city.id,
  () => {
    if (chart && geoReady.value) {
      chart.setOption({ series: [{ id: 'city', data: cityPoints(el.value, props.overview) }] })
    }
  },
)

onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div class="map-view">
    <div v-if="loadingGeo" class="map-status">地图加载中…</div>
    <div v-else-if="!geoReady" class="map-status">地图数据加载失败，请刷新重试</div>
    <div ref="chartEl" class="map-canvas" />

    <!-- 缩放控制 -->
    <div class="zoom-ctrl">
      <button class="zoom-btn" title="放大" @click="zoomBy(1.4)">+</button>
      <button class="zoom-btn" title="缩小" @click="zoomBy(1 / 1.4)">−</button>
      <button class="zoom-btn" title="复位" @click="resetView">⤢</button>
    </div>
  </div>
</template>

<style scoped>
.map-view {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #eef2f6;
}
.map-canvas {
  width: 100%;
  height: 100%;
}
.map-status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  font-size: 14px;
  z-index: 5;
}
.zoom-ctrl {
  position: absolute;
  right: 18px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 6px;
  z-index: 6;
}
.zoom-btn {
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.94);
  color: #374151;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  transition: background 0.15s;
}
.zoom-btn:hover {
  background: #ffffff;
}
</style>
