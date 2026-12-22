<script setup lang="ts">
/**
 * 全屏中国地图主视图（Leaflet + 高德路网瓦片底图）：
 * - 真实地图底图（含路网与地名注记），叠加 china.json 合规省界（含台湾/九段线/南海诸岛）
 * - 全国地级市以上站点做 IDW 插值，生成半透明栅格覆盖层，颜色丝滑过渡
 * - 城市点位点击后在其附近弹出天气标签（可关闭，可进入详细预报）
 * - 切换要素仅重绘覆盖层与标签数值，不改变地图缩放比例
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { createApp, h } from 'vue'
import ElementPlus from 'element-plus'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import { useWeatherStore } from '@/stores/weather'
import { CITIES } from '@/config/cities'
import { mapElementOf } from '@/config/mapVisual'
import { DEFAULT_TILE_SOURCE } from '@/config/tiles'
import { renderInterpRaster, RASTER_BOUNDS } from '@/utils/interpolate'
import type { Station } from '@/utils/interpolate'
import CityPopup from './CityPopup.vue'
import type { ElementKey } from '@/config/elements'
import type { CityInfo, WeatherNow, WeatherNowMap } from '@/types/weather'

const props = defineProps<{
  element: ElementKey
  overview: WeatherNowMap
}>()

const emit = defineEmits<{
  (e: 'city-click', city: CityInfo): void
  (e: 'detail'): void
}>()

const store = useWeatherStore()

const mapEl = ref<HTMLDivElement>()
const southSeaEl = ref<HTMLDivElement>()
const tileOk = ref(true)

const INIT_CENTER: [number, number] = [35.5, 104]
const INIT_ZOOM = 5

/**
 * 缩放级别 → 每省显示城市数（按 CITIES 内各省顺序取前 N，省会通常排首位）。
 * zoom 越小城市越稀疏，从源头减少 marker 数量，避免低缩放全国视野卡顿。
 * zoom > 最后一个 maxZoom 时显示全部城市。
 */
const ZOOM_STEPS: Array<{ maxZoom: number; perProvince: number }> = [
  { maxZoom: 4, perProvince: 1 },
  { maxZoom: 5, perProvince: 1 },
  { maxZoom: 6, perProvince: 2 },
  { maxZoom: 7, perProvince: 4 },
  { maxZoom: 8, perProvince: 8 },
]

let map: L.Map | null = null
let southSeaMap: L.Map | null = null
let tileLayer: L.TileLayer | null = null
let overlay: L.ImageOverlay | null = null
let cityLayer: L.LayerGroup | null = null
let popup: L.Popup | null = null
let popupApp: ReturnType<typeof createApp> | null = null
let resizeObserver: ResizeObserver | null = null
let tileErrorCount = 0

const legend = ref<{ min: number; max: number; colors: string[]; unit: string; decimals: number; label: string } | null>(null)

const curElement = computed(() => mapElementOf(props.element))

const legendGradient = computed(() => {
  if (!legend.value) return ''
  return `linear-gradient(to top, ${legend.value.colors.join(',')})`
})

/** 省级行政中心（每个 adm1 首个城市），低缩放级别始终显示名称 */
function majorCityIds(): Set<string> {
  const set = new Set<string>()
  const seen = new Set<string>()
  for (const c of CITIES) {
    if (!seen.has(c.adm1)) {
      seen.add(c.adm1)
      set.add(c.id)
    }
  }
  return set
}

/** 按缩放级别返回应显示的城市（各省取前 N 个，zoom 越高城市越密，降低 marker 总量） */
function citiesForZoom(zoom: number): CityInfo[] {
  let perProvince = Number.MAX_SAFE_INTEGER
  for (const step of ZOOM_STEPS) {
    if (zoom <= step.maxZoom) {
      perProvince = step.perProvince
      break
    }
  }
  if (perProvince === Number.MAX_SAFE_INTEGER) return CITIES

  const grouped = new Map<string, CityInfo[]>()
  for (const c of CITIES) {
    const arr = grouped.get(c.adm1)
    if (arr) arr.push(c)
    else grouped.set(c.adm1, [c])
  }
  const result: CityInfo[] = []
  for (const arr of grouped.values()) result.push(...arr.slice(0, perProvince))
  return result
}

/** 由总览数据构建插值站点 */
function buildStations(): Station[] {
  const el = curElement.value
  const st: Station[] = []
  for (const c of CITIES) {
    const now = props.overview[c.id]
    if (now) st.push({ lon: c.lon, lat: c.lat, value: el.get(now) })
  }
  return st
}

/** 更新插值覆盖层与图例（CPU 上色路径） */
function updateOverlay() {
  if (!map) return
  const el = curElement.value
  const stations = buildStations()
  if (!stations.length) return

  // 分辨率自适应容器 × devicePixelRatio（封顶 1600×1200）
  const container = map.getContainer()
  const dpr = window.devicePixelRatio || 1
  const raster = renderInterpRaster(stations, el.colors, {
    width: (container.clientWidth || 800) * dpr,
    height: (container.clientHeight || 600) * dpr,
  })
  if (!raster) return
  const url = raster.canvas.toDataURL('image/png')
  const bounds = L.latLngBounds(
    [RASTER_BOUNDS.south, RASTER_BOUNDS.west],
    [RASTER_BOUNDS.north, RASTER_BOUNDS.east],
  )
  if (overlay) {
    overlay.setUrl(url)
    overlay.setBounds(bounds)
  } else {
    overlay = L.imageOverlay(url, bounds, { opacity: 0.9, interactive: false }).addTo(map)
  }
  legend.value = { min: raster.min, max: raster.max, colors: el.colors, unit: el.unit, decimals: el.decimals, label: el.label }
}

/** 渲染城市点位与名称标签（按缩放级别控制城市数量，避免低缩放卡顿） */
function renderCities() {
  if (!map) return
  cityLayer?.clearLayers()
  const el = curElement.value
  const zoom = map.getZoom() ?? INIT_ZOOM
  const majorIds = majorCityIds()
  const selectedId = store.city.id

  const visible = citiesForZoom(zoom)
  // 选中城市始终可见（即使超出当前缩放密度）
  const selCity = CITIES.find((c) => c.id === selectedId)
  if (selCity && !visible.some((c) => c.id === selectedId)) visible.push(selCity)

  for (const c of visible) {
    const now = props.overview[c.id]
    const val = now ? el.get(now) : null
    const isMajor = majorIds.has(c.id)
    const isSel = c.id === selectedId

    // 视觉小点（不参与交互，仅展示）
    L.circleMarker([c.lat, c.lon], {
      radius: isSel ? 6 : isMajor ? 4 : 2.6,
      color: '#ffffff',
      weight: 1.2,
      fillColor: isSel ? '#ef4444' : isMajor ? '#334155' : '#64748b',
      fillOpacity: isSel ? 1 : isMajor ? 0.9 : 0.7,
      interactive: false,
    }).addTo(cityLayer!)

    // 透明大热区（扩大点击响应范围，视觉不可见）
    const hit = L.circleMarker([c.lat, c.lon], {
      radius: 11,
      stroke: false,
      fillOpacity: 0,
      interactive: true,
    })
    const label = val != null ? `${c.name} ${val.toFixed(el.decimals)}${el.unit}` : c.name
    hit.bindTooltip(label, {
      permanent: true,
      direction: 'right',
      className: 'city-label',
      offset: [4, 0],
      opacity: 1,
    })
    hit.on('click', () => onCityClick(c))
    hit.addTo(cityLayer!)
  }
}

/** 点击城市：通知外层加载详情，并在城市附近弹出天气标签 */
function onCityClick(c: CityInfo) {
  emit('city-click', c)
  openWeatherPopup(c)
}

function openWeatherPopup(city: CityInfo) {
  if (!map) return
  if (!popup) {
    popup = L.popup({
      closeButton: false,
      autoClose: false,
      autoPan: true,
      offset: [0, -10],
      className: 'city-weather-popup',
      maxWidth: 340,
    })
  }
  popup.setLatLng([city.lat, city.lon]).setContent(mountPopup(city)).openOn(map)
}

/** 将 CityPopup 组件渲染进 popup 容器（now 随总览数据响应式更新） */
function mountPopup(city: CityInfo): HTMLElement {
  const container = document.createElement('div')
  if (popupApp) {
    popupApp.unmount()
    popupApp = null
  }
  popupApp = createApp(
    {
      props: ['city'],
      setup(pp) {
        const now = computed<WeatherNow | null>(() => props.overview[pp.city.id] ?? null)
        const onClose = () => {
          if (popup && map) map.closePopup()
        }
        const onDetail = () => emit('detail')
        return () => h(CityPopup, { city: pp.city, now: now.value, onClose, onDetail })
      },
    },
    { city },
  )
  popupApp.use(ElementPlus)
  for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
    popupApp.component(key, component)
  }
  popupApp.mount(container)
  return container
}

/** 瓦片加载失败 -> 降级为纯边界图模式 */
function onTileError() {
  tileErrorCount += 1
  if (tileErrorCount >= 6 && tileOk.value) {
    tileOk.value = false
    tileLayer?.remove()
    tileLayer = null
    if (map) map.getContainer().classList.add('no-tiles')
  }
}

async function loadBoundary() {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}china.json`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const geo = await res.json()
    const feats: any[] = geo.features ?? []
    // 分离九段线（南海诸岛海域边界）与省级边界
    const jd = feats.find((f) => f.properties?.adcode === '100000_JD')
    const mainFeats = feats.filter((f) => f.properties?.adcode !== '100000_JD')
    // 主图：省级边界
    if (map) {
      L.geoJSON({ type: 'FeatureCollection', features: mainFeats } as any, {
        style: { color: '#8a94a6', weight: 1, fillColor: 'transparent', fillOpacity: 0 },
        interactive: false,
      }).addTo(map)
    }
    // 南海诸岛缩略图：九段线 + 海南省（含海南岛与南海诸岛岛屿）
    if (jd && southSeaEl.value) {
      southSeaMap = L.map(southSeaEl.value, {
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        zoomSnap: 0.5,
      })
      L.geoJSON(jd, {
        style: { color: '#475569', weight: 1.4, fillColor: '#dbe4ee', fillOpacity: 0.5 },
        interactive: false,
      }).addTo(southSeaMap)
      // 叠加南海诸岛岛屿（海南省 feature）
      const hainan = mainFeats.find((f) => f.properties?.name === '海南省')
      if (hainan) {
        L.geoJSON(hainan, {
          style: { color: '#8a94a6', weight: 0.8, fillColor: '#cbd5e1', fillOpacity: 0.85 },
          interactive: false,
        }).addTo(southSeaMap)
      }
      const bounds = L.geoJSON(jd).getBounds()
      southSeaMap.fitBounds(bounds.pad(0.06))
    }
  } catch {
    /* 边界加载失败不阻断地图，瓦片底图仍可用 */
  }
}

function zoomIn() {
  map?.zoomIn()
}
function zoomOut() {
  map?.zoomOut()
}
function resetView() {
  map?.setView(INIT_CENTER, INIT_ZOOM)
}

function onZoomChange() {
  renderCities()
}

onMounted(() => {
  if (!mapEl.value) return
  map = L.map(mapEl.value, {
    zoomControl: false,
    center: INIT_CENTER,
    zoom: INIT_ZOOM,
    minZoom: 3,
    maxZoom: 12,
    maxBounds: L.latLngBounds([5, 60], [62, 150]),
    maxBoundsViscosity: 0.8,
    attributionControl: false,
  })

  // 瓦片底图
  tileLayer = L.tileLayer(DEFAULT_TILE_SOURCE.url, {
    subdomains: DEFAULT_TILE_SOURCE.subdomains,
    maxZoom: DEFAULT_TILE_SOURCE.maxZoom,
    attribution: DEFAULT_TILE_SOURCE.attribution,
  }).addTo(map)
  tileLayer.on('tileerror', onTileError)

  // 合规边界（省界 + 九段线 + 南海诸岛）
  loadBoundary()

  // 城市点位层
  cityLayer = L.layerGroup().addTo(map)

  // 初始渲染
  updateOverlay()
  renderCities()

  map.on('zoomend', onZoomChange)

  resizeObserver = new ResizeObserver(() => map?.invalidateSize())
  resizeObserver.observe(mapEl.value)
})

// 要素切换或总览更新：仅重绘覆盖层与标签，缩放保持不变
watch(
  () => props.element,
  () => {
    updateOverlay()
    renderCities()
  },
)
watch(
  () => props.overview,
  () => {
    updateOverlay()
    renderCities()
  },
)

// 选中城市变化：仅更新点位高亮
watch(
  () => store.city.id,
  () => renderCities(),
)

onBeforeUnmount(() => {
  popupApp?.unmount()
  popupApp = null
  resizeObserver?.disconnect()
  southSeaMap?.remove()
  southSeaMap = null
  map?.remove()
  map = null
})
</script>

<template>
  <div class="map-view">
    <div ref="mapEl" class="map-canvas" />

    <!-- 南海诸岛缩略图 -->
    <div ref="southSeaEl" class="south-sea" title="南海诸岛" />

    <!-- 缩放控制 -->
    <div class="zoom-ctrl">
      <button class="zoom-btn" title="放大" @click="zoomIn">+</button>
      <button class="zoom-btn" title="缩小" @click="zoomOut">−</button>
      <button class="zoom-btn" title="复位" @click="resetView">⤢</button>
    </div>

    <!-- 图例 -->
    <div v-if="legend" class="legend">
      <div class="legend-colors" :style="{ background: legendGradient }" />
      <div class="legend-scale">
        <span class="legend-hi">{{ legend.max.toFixed(legend.decimals) }}{{ legend.unit }}</span>
        <span class="legend-label">{{ legend.label }}</span>
        <span class="legend-lo">{{ legend.min.toFixed(legend.decimals) }}{{ legend.unit }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.map-view {
  position: absolute;
  inset: 0;
  /* 建立独立层叠上下文，把 Leaflet 内部 400~700 的高 z-index 面板隔离在地图内，
     避免盖住上层的详情面板等浮层 */
  z-index: 0;
  overflow: hidden;
  background: #e9eef3;
}
.map-canvas {
  width: 100%;
  height: 100%;
  background: #e9eef3;
}
.map-canvas.no-tiles {
  background: #f2f6f9;
}
.zoom-ctrl {
  position: absolute;
  right: 18px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 6px;
  z-index: 500;
}
.south-sea {
  position: absolute;
  right: 18px;
  bottom: 42px;
  width: 136px;
  height: 156px;
  z-index: 500;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
  background: #eef3f8;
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
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
  transition: background 0.15s;
}
.zoom-btn:hover {
  background: #ffffff;
}
.legend {
  position: absolute;
  right: 18px;
  bottom: 210px;
  z-index: 500;
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
  backdrop-filter: blur(8px);
}
.legend-colors {
  width: 14px;
  height: 130px;
  border-radius: 6px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
}
.legend-scale {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 130px;
  font-size: 11px;
  color: #64748b;
  text-align: center;
}
.legend-hi,
.legend-lo {
  font-variant-numeric: tabular-nums;
}
.legend-label {
  font-weight: 600;
  color: #1e293b;
}

/* Leaflet 动态 DOM（地图容器内），需 :deep 穿透 scoped */
:deep(.city-label) {
  background: rgba(255, 255, 255, 0.9);
  border: none;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 11px;
  color: #1f2937;
  font-weight: 500;
  white-space: nowrap;
}
:deep(.city-label::before) {
  display: none;
}
:deep(.city-weather-popup .leaflet-popup-content-wrapper) {
  background: transparent;
  box-shadow: none;
  border-radius: 0;
  padding: 0;
}
:deep(.city-weather-popup .leaflet-popup-content) {
  margin: 0;
  width: auto !important;
}
:deep(.city-weather-popup .leaflet-popup-tip) {
  display: none;
}
</style>
