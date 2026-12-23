<script setup lang="ts">
/**
 * 全屏中国地图主视图（Leaflet + 高德路网瓦片底图）：
 * - 真实地图底图（含路网与地名注记），叠加 china.json 合规省界（含台湾/九段线/南海诸岛）
 * - 全国地级市 + 县级行政区站点做 IDW 插值，生成半透明栅格覆盖层，颜色丝滑过渡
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
import { COUNTIES } from '@/config/counties'
import { mapElementOf } from '@/config/mapVisual'
import { DEFAULT_TILE_SOURCE } from '@/config/tiles'
import { RASTER_BOUNDS } from '@/utils/interpolate'
import type { Station } from '@/utils/interpolate'
import { windDirAngle } from '@/utils/windDir'
import { renderInterpRasterAsync, disposeInterpWorker } from '@/utils/interpClient'
import { RasterCanvasOverlay } from '@/utils/canvasOverlay'
import CityPopup from './CityPopup.vue'
import type { MapElementKey } from '@/config/elements'
import type { CityInfo, WeatherNow, WeatherNowMap } from '@/types/weather'

const props = defineProps<{
  element: MapElementKey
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

/**
 * 插值站点全量（地级市真实观测 + 全部县级行政区派生值），供 buildStations 遍历。
 * 县 / 县级市 / 市辖区共同参与插值渲染。
 */
const ALL_STATIONS: CityInfo[] = [...CITIES, ...COUNTIES]

/**
 * 县级行政区点位缩放阶梯：zoom 越大点位越密（按所属地级市 adm2 分组，每组取前 N）。
 * 全国视野（zoom≤7）不显示县级点位，避免过密遮挡；放大到省市后逐级展开。
 */
const COUNTY_ZOOM_STEPS: Array<{ maxZoom: number; perAdm2: number }> = [
  { maxZoom: 7, perAdm2: 0 },
  { maxZoom: 8, perAdm2: 1 },
  { maxZoom: 9, perAdm2: 3 },
  { maxZoom: 10, perAdm2: 6 },
  { maxZoom: 11, perAdm2: 12 },
]

let map: L.Map | null = null
let southSeaMap: L.Map | null = null
let tileLayer: L.TileLayer | null = null
let overlay: RasterCanvasOverlay | null = null
let cityLayer: L.LayerGroup | null = null
let popup: L.Popup | null = null
let popupApp: ReturnType<typeof createApp> | null = null
let resizeObserver: ResizeObserver | null = null
let tileErrorCount = 0
let zoomRenderTimer: ReturnType<typeof setTimeout> | null = null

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

/** 按缩放级别返回应显示的县级行政区点位（县 / 县级市 / 市辖区，按所属地级市 adm2 分组，每组取前 N；zoom≤7 返回空） */
function countiesForZoom(zoom: number): CityInfo[] {
  let perAdm2 = Number.MAX_SAFE_INTEGER
  for (const step of COUNTY_ZOOM_STEPS) {
    if (zoom <= step.maxZoom) {
      perAdm2 = step.perAdm2
      break
    }
  }
  if (perAdm2 === 0) return []
  if (perAdm2 === Number.MAX_SAFE_INTEGER) return COUNTIES

  const grouped = new Map<string, CityInfo[]>()
  for (const c of COUNTIES) {
    const arr = grouped.get(c.adm2)
    if (arr) arr.push(c)
    else grouped.set(c.adm2, [c])
  }
  const result: CityInfo[] = []
  for (const arr of grouped.values()) result.push(...arr.slice(0, perAdm2))
  return result
}

/**
 * 城市点位 divIcon：把「图标（圆点/风向箭头）+ 常驻天气文字标签」合并进单个 DOM，
 * 替代「视觉标记 + 透明热区 + permanent tooltip」三层结构，显著降低缩放时的 DOM 重建开销。
 * 图标中心对齐经纬度点（iconSize 为 0，子元素绝对定位偏移），文字标签从图标右侧流出。
 */
interface CityPinOptions {
  label: string
  dotRadius?: number
  dotFill?: string
  dotOpacity?: number
  arrowSize?: number
  arrowAngle?: number
  arrowStroke?: string
}

function cityPinIcon(opts: CityPinOptions): L.DivIcon {
  let iconHtml = ''
  let labelLeft = 7
  if (opts.arrowSize != null) {
    const angle = opts.arrowAngle ?? 0
    const stroke = opts.arrowStroke ?? '#475569'
    const s = opts.arrowSize
    iconHtml =
      `<svg class="pin-arrow" width="${s}" height="${s}" viewBox="0 0 16 16">` +
      `<path d="M8 1 L14 13 L8 9 L2 13 Z" transform="rotate(${angle} 8 8)" fill="#ffffff" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round"/>` +
      '</svg>'
    labelLeft = Math.round(s / 2) + 3
  } else {
    const r = opts.dotRadius ?? 4
    const fill = opts.dotFill ?? '#64748b'
    const opacity = opts.dotOpacity ?? 0.7
    iconHtml = `<span class="pin-dot" style="width:${r * 2}px;height:${r * 2}px;background:${fill};opacity:${opacity};"></span>`
    labelLeft = r + 3
  }
  const html = `<div class="city-pin">${iconHtml}<span class="pin-label" style="left:${labelLeft}px">${opts.label}</span></div>`
  return L.divIcon({
    className: 'city-pin-icon',
    html,
    iconSize: [0, 0],
  })
}

/** 由总览数据构建插值站点（地级市真实观测 + 县级市派生值，共同参与插值着色） */
function buildStations(): Station[] {
  const el = curElement.value
  if (!el) return []
  const st: Station[] = []
  for (const c of ALL_STATIONS) {
    const now = props.overview[c.id]
    if (now) st.push({ lon: c.lon, lat: c.lat, value: el.get(now) })
  }
  return st
}

/** 异步渲染序号：要素/数据快速切换时，丢弃过期的 worker 结果 */
let rasterSeq = 0

/** 更新插值覆盖层与图例（worker 异步渲染，主线程零阻塞） */
async function updateOverlay() {
  if (!map) return
  const el = curElement.value
  // 「无」：关闭可视化，移除覆盖层与图例
  if (!el) {
    overlay?.remove()
    overlay = null
    legend.value = null
    return
  }
  const stations = buildStations()
  if (!stations.length) {
    // 无可用数据（如总览为空）：移除旧覆盖层与图例，避免地图残留过期颜色误导用户
    overlay?.remove()
    overlay = null
    legend.value = null
    return
  }

  const seq = ++rasterSeq

  // 降分辨率（P1）：栅格只是半透明覆盖层，无需 DPR 放大；
  // 固定上限 min(clientWidth, 960)，像素量较 DPR×2 降到约 1/4，DPR×3 降到约 1/9。
  const container = map.getContainer()
  const clientW = container.clientWidth || 800
  const clientH = container.clientHeight || 600
  const width = Math.min(clientW, 960)
  const height = Math.round(width * (clientH / clientW))

  const result = await renderInterpRasterAsync(stations, el.colors, width, height).catch((e) => {
    console.error('[interp] 栅格渲染失败', e)
    return null
  })
  if (!result) return
  if (seq !== rasterSeq) {
    // 过期结果直接丢弃，并释放位图，避免频繁切换要素时显存泄漏
    result.bitmap.close()
    return
  }

  const bounds = L.latLngBounds(
    [RASTER_BOUNDS.south, RASTER_BOUNDS.west],
    [RASTER_BOUNDS.north, RASTER_BOUNDS.east],
  )
  if (overlay) {
    overlay.setBitmap(result.bitmap)
    overlay.setBounds(bounds)
  } else {
    overlay = new RasterCanvasOverlay(bounds).setBitmap(result.bitmap).addTo(map)
  }
  // 图例标注：要素配置了 legendDomain 时固定显示该上下界（色带映射仍为动态压缩）；
  // 否则显示插值场的实际数据区间。
  const legendMin = el.legendDomain ? el.legendDomain[0] : result.min
  const legendMax = el.legendDomain ? el.legendDomain[1] : result.max
  legend.value = { min: legendMin, max: legendMax, colors: el.colors, unit: el.unit, decimals: el.decimals, label: el.label }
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
    const val = el && now ? el.get(now) : null
    const isMajor = majorIds.has(c.id)
    const isSel = c.id === selectedId
    const label = val != null && el ? `${c.name} ${val.toFixed(el.decimals)}${el.unit}` : c.name

    // 单个 divIcon 承载「图标 + 常驻标签」，点击进详情（无独立 tooltip / 热区）
    const icon =
      el && el.key === 'wind' && now
        ? cityPinIcon({
            label,
            arrowSize: 18,
            arrowAngle: windDirAngle(now.windDir),
            arrowStroke: isSel ? '#dc2626' : '#475569',
          })
        : cityPinIcon({
            label,
            dotRadius: isSel ? 7 : isMajor ? 5 : 4,
            dotFill: isSel ? '#ef4444' : isMajor ? '#334155' : '#64748b',
            dotOpacity: isSel ? 1 : isMajor ? 0.9 : 0.7,
          })

    L.marker([c.lat, c.lon], {
      icon,
      interactive: true,
      zIndexOffset: isSel ? 1000 : 0,
    })
      .on('click', () => onCityClick(c))
      .addTo(cityLayer!)
  }

  // 县级行政区点位（zoom≥8 才显示，按所属地级市密度控制；无 hover，仅点击进详情）
  const counties = countiesForZoom(zoom)
  const selCounty = COUNTIES.find((c) => c.id === selectedId)
  if (selCounty && !counties.some((c) => c.id === selectedId)) counties.push(selCounty)

  for (const c of counties) {
    const now = props.overview[c.id]
    if (!now) continue
    const val = el ? el.get(now) : null
    const isSel = c.id === selectedId
    const label = val != null && el ? `${c.name} ${val.toFixed(el.decimals)}${el.unit}` : c.name

    // 单个 divIcon 承载「图标 + 常驻标签」，点击进详情（无独立 tooltip）
    const icon =
      el && el.key === 'wind'
        ? cityPinIcon({
            label,
            arrowSize: 14,
            arrowAngle: windDirAngle(now.windDir),
            arrowStroke: isSel ? '#dc2626' : '#475569',
          })
        : cityPinIcon({
            label,
            dotRadius: isSel ? 6 : 2.6,
            dotFill: isSel ? '#ef4444' : '#64748b',
            dotOpacity: isSel ? 1 : 0.7,
          })

    L.marker([c.lat, c.lon], {
      icon,
      interactive: true,
      zIndexOffset: isSel ? 1000 : 0,
    })
      .on('click', () => onCityClick(c))
      .addTo(cityLayer!)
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
    // 弹窗关闭时卸载内部 Vue 应用，避免实例滞留
    popup.on('remove', () => {
      popupApp?.unmount()
      popupApp = null
    })
  }
  popup.setLatLng([city.lat, city.lon]).setContent(mountPopup(city)).openOn(map)
}

/** 将 CityPopup 组件渲染进 popup 容器（now 与详情共用 store.nowOf：真实观测优先、总览兜底） */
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
        // 与详情面板共用 nowOf：详情真实观测加载后即时同步，否则回退地图总览（含县级行政区插值派生值）
        const now = computed<WeatherNow | null>(() => store.nowOf(pp.city.id))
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

/** 取消待执行的点位重建（缩放动画开始/中途，避免打断流畅缩放） */
function cancelZoomRender() {
  if (zoomRenderTimer !== null) {
    clearTimeout(zoomRenderTimer)
    zoomRenderTimer = null
  }
}

/** 缩放结束：防抖重建点位。快速连续缩放时合并为一次，避免反复 clearLayers 重建 DOM */
function onZoomChange() {
  cancelZoomRender()
  zoomRenderTimer = setTimeout(() => {
    zoomRenderTimer = null
    renderCities()
  }, 120)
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
  map.on('zoomstart', cancelZoomRender)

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
  cancelZoomRender()
  popupApp?.unmount()
  popupApp = null
  disposeInterpWorker()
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
:deep(.city-pin-icon) {
  background: transparent;
  border: none;
}
:deep(.city-pin) {
  position: relative;
  width: 0;
  height: 0;
}
:deep(.pin-dot) {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1.2px solid #ffffff;
  box-sizing: border-box;
}
:deep(.pin-arrow) {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate(-50%, -50%);
}
:deep(.pin-label) {
  position: absolute;
  top: 0;
  transform: translateY(-50%);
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
