<script setup lang="ts">
/**
 * 全屏地图主界面：
 * - 高德路网底图占满全屏，全国城市要素做插值着色
 * - 顶部要素选择条切换着色要素（切换时保持缩放不变）
 * - 点击城市 -> 在城市附近弹出天气标签（可 × 关闭）-> 可打开右侧详细面板
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useWeatherStore } from '@/stores/weather'
import MapView from './components/MapView.vue'
import ElementSelector from './components/ElementSelector.vue'
import DetailPanel from './components/DetailPanel.vue'
import RefreshButton from './components/RefreshButton.vue'
import type { MapElementKey } from '@/config/elements'
import type { CityInfo } from '@/types/weather'
import { cityLabel } from '@/utils/cityName'

const store = useWeatherStore()

const element = ref<MapElementKey>('temp')
const showDetail = ref(false)
const searchKeyword = ref('')

onMounted(() => {
  store.loadOverview()
  // 启用实况自动刷新（间隔由 VITE_AUTO_REFRESH_MS 控制，缺省 10 分钟）
  store.startAutoRefresh()
  // 探测实际数据源，用于页脚来源标注
  store.loadHealth()
})

onBeforeUnmount(() => {
  store.stopAutoRefresh()
})

/** 页脚数据来源文案：按实际数据源标注，失败时给出错误提示而非静默展示 */
const footerText = computed(() => {
  if (store.overviewLoading) return '正在加载全国天气…'
  if (store.overviewError) return `全国天气加载失败：${store.overviewError}`
  if (store.providerName === 'mock') return '数据来源：内置模拟数据 · 点击城市查看天气'
  if (store.providerName === 'qweather') return '数据来源：和风天气开放平台 · 点击城市查看天气'
  return '点击城市查看天气'
})

function onCityClick(city: CityInfo) {
  store.loadCity(city)
}

function openDetail() {
  showDetail.value = true
}

function closeDetail() {
  showDetail.value = false
}

// 城市搜索（顶部右上角）：返回 Promise 建议列表（Element Plus 推荐方式）
async function searchSuggestions(q: string): Promise<any[]> {
  const kw = q.trim()
  if (!kw) return []
  const cities = await store.searchCities(kw)
  return cities.map((c) => ({ value: cityLabel(c), city: c }))
}

function onSearchSelect(item: any) {
  if (!item?.city) return
  searchKeyword.value = ''
  onCityClick(item.city)
  // 选中后打开详细预报面板，让搜索结果有明确反馈
  showDetail.value = true
}
</script>

<template>
  <div class="app">
    <MapView :element="element" :overview="store.overviewWithCounties" @city-click="onCityClick" @detail="openDetail" />

    <!-- 顶部：品牌 + 要素选择条 + 搜索 -->
    <header class="topbar">
      <div class="brand">
        <span class="brand-dot" />
        <span class="brand-name">天气查询系统</span>
      </div>

      <ElementSelector v-model="element" />

      <div class="topbar-right">
        <div class="search">
          <el-autocomplete
            v-model="searchKeyword"
            placeholder="搜索城市…"
            :fetch-suggestions="searchSuggestions"
            :trigger-on-focus="false"
            clearable
            @select="onSearchSelect"
          />
        </div>
        <RefreshButton />
      </div>
    </header>

    <!-- 详细预报面板 -->
    <DetailPanel v-if="showDetail" @close="closeDetail" />

    <footer class="footnote">
      {{ footerText }}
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
  z-index: 1000;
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
.topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.search {
  width: 220px;
}
.search :deep(.el-input__wrapper) {
  border-radius: 999px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
}
.footnote {
  position: absolute;
  left: 16px;
  bottom: 12px;
  z-index: 1000;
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
