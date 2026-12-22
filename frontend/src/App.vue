<script setup lang="ts">
/**
 * 全屏地图主界面：
 * - 地图占满全屏，省级行政区按所选要素着色
 * - 顶部要素选择条切换着色要素
 * - 点击城市 -> 浮现悬浮天气标签（可 × 关闭）
 * - 标签内「查看详细预报」-> 打开右侧详细面板
 */
import { computed, onMounted, ref } from 'vue'
import { useWeatherStore } from '@/stores/weather'
import MapView from './components/MapView.vue'
import ElementSelector from './components/ElementSelector.vue'
import CityPopup from './components/CityPopup.vue'
import DetailPanel from './components/DetailPanel.vue'
import type { ElementKey } from '@/config/elements'
import type { CityInfo, WeatherNow } from '@/types/weather'

const store = useWeatherStore()

const element = ref<ElementKey>('temp')
const popupCity = ref<CityInfo | null>(null)
const showDetail = ref(false)

const popupNow = computed<WeatherNow | null>(() => {
  if (!popupCity.value) return null
  const id = popupCity.value.id
  return store.overviewOf(id) ?? (store.city.id === id ? store.now : null)
})

onMounted(() => {
  store.loadOverview()
})

function onCityClick(city: CityInfo) {
  popupCity.value = city
  store.loadCity(city)
}

function closePopup() {
  popupCity.value = null
}

function openDetail() {
  showDetail.value = true
}

function closeDetail() {
  showDetail.value = false
}

// 城市搜索（顶部右上角）
async function searchSuggestions(q: string, cb: (list: any[]) => void) {
  const kw = q.trim()
  if (!kw) return cb([])
  const cities = await store.searchCities(kw)
  cb(cities.map((c) => ({ value: `${c.name} · ${c.adm1}`, city: c })))
}

function onSearchSelect(item: any) {
  if (item?.city) onCityClick(item.city)
}
</script>

<template>
  <div class="app">
    <MapView :element="element" :overview="store.overview" @city-click="onCityClick" />

    <!-- 顶部：品牌 + 要素选择条 + 搜索 -->
    <header class="topbar">
      <div class="brand">
        <span class="brand-dot" />
        <span class="brand-name">气象要素可视化</span>
      </div>

      <ElementSelector v-model="element" />

      <div class="search">
        <el-autocomplete
          placeholder="搜索城市…"
          :fetch-suggestions="searchSuggestions"
          :trigger-on-focus="false"
          clearable
          @select="onSearchSelect"
        />
      </div>
    </header>

    <!-- 悬浮天气标签 -->
    <transition name="pop">
      <div v-if="popupCity" class="popup-float">
        <CityPopup :city="popupCity" :now="popupNow" @close="closePopup" @detail="openDetail" />
      </div>
    </transition>

    <!-- 详细预报面板 -->
    <DetailPanel v-if="showDetail" @close="closeDetail" />

    <footer class="footnote">
      {{ store.overviewLoading ? '正在加载全国天气…' : '数据来源：和风天气开放平台（模拟数据）· 点击城市查看天气' }}
    </footer>
  </div>
</template>

<style scoped>
.app {
  position: fixed;
  inset: 0;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC',
    'Hiragino Sans GB', 'Microsoft YaHei', Arial, sans-serif;
}
.topbar {
  position: absolute;
  top: 14px;
  left: 0;
  right: 0;
  padding: 0 16px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  pointer-events: none;
  z-index: 20;
}
.topbar > * {
  pointer-events: auto;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 999px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
  backdrop-filter: blur(8px);
}
.brand-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: linear-gradient(135deg, #409eff, #67c23a);
}
.brand-name {
  font-size: 14px;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
}
.search {
  width: 220px;
}
.search :deep(.el-input__wrapper) {
  border-radius: 999px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
}
.popup-float {
  position: absolute;
  left: 20px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 30;
}
.pop-enter-active,
.pop-leave-active {
  transition: all 0.2s ease;
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(-46%) scale(0.96);
}
.footnote {
  position: absolute;
  left: 16px;
  bottom: 12px;
  z-index: 10;
  padding: 4px 12px;
  background: rgba(255, 255, 255, 0.78);
  border-radius: 999px;
  font-size: 12px;
  color: #64748b;
  pointer-events: none;
}
@media (max-width: 900px) {
  .topbar {
    flex-wrap: wrap;
  }
  .brand-name {
    display: none;
  }
  .search {
    width: 150px;
  }
}
</style>
