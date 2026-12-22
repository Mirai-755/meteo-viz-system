<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useWeatherStore } from '@/stores/weather'
import SearchBar from './components/SearchBar.vue'
import NowCard from './components/NowCard.vue'
import TrendChart from './components/TrendChart.vue'
import RainChart from './components/RainChart.vue'
import WindChart from './components/WindChart.vue'
import HourlyPanel from './components/HourlyPanel.vue'
import DailyPanel from './components/DailyPanel.vue'
import ComparePanel from './components/ComparePanel.vue'

const store = useWeatherStore()
const forecastTab = ref('hourly')

onMounted(() => {
  store.loadCity(store.city)
  store.startAutoRefresh()
})

onBeforeUnmount(() => store.stopAutoRefresh())

function retry() {
  store.loadCity(store.city)
}
</script>

<template>
  <div class="page-container">
    <SearchBar />

    <!-- 配额/错误横幅 -->
    <el-alert
      v-if="store.error"
      :title="store.error"
      type="warning"
      show-icon
      :closable="false"
      class="error-banner"
    >
      <template #default>
        <el-button size="small" type="primary" link @click="retry">重试</el-button>
      </template>
    </el-alert>

    <!-- 首次加载骨架屏 -->
    <template v-if="store.loading && !store.now">
      <el-skeleton :rows="3" animated class="card skeleton-block" />
      <el-skeleton :rows="6" animated class="card skeleton-block" />
    </template>

    <template v-else>
      <div v-loading="store.loading" class="content">
        <NowCard
          v-if="store.now"
          :city-name="store.city.name"
          :now="store.now"
          :temp-max="store.tempRange24h.max"
          :temp-min="store.tempRange24h.min"
          :refreshing="store.refreshing"
        />

        <div class="card section">
          <h3 class="section-title">要素趋势 · 未来 24 小时</h3>
          <TrendChart :data="store.trendSeries" />
        </div>

        <div class="chart-row">
          <div class="card section">
            <h3 class="section-title">逐时降水</h3>
            <RainChart :data="store.trendSeries" />
          </div>
          <div class="card section">
            <h3 class="section-title">风速风向</h3>
            <WindChart :data="store.trendSeries" />
          </div>
        </div>

        <div class="card section">
          <h3 class="section-title">天气预报</h3>
          <el-tabs v-model="forecastTab">
            <el-tab-pane label="逐小时预报" name="hourly">
              <HourlyPanel :items="store.hourly" />
            </el-tab-pane>
            <el-tab-pane label="逐日预报（7 天）" name="daily">
              <DailyPanel :items="store.daily" />
            </el-tab-pane>
          </el-tabs>
        </div>

        <ComparePanel />
      </div>
    </template>

    <footer class="page-footer muted">
      数据来源：和风天气开放平台（开发版）· 仅用于学习演示
    </footer>
  </div>
</template>

<style scoped>
.error-banner {
  margin-bottom: 12px;
}
.skeleton-block {
  margin-bottom: 12px;
  padding: 20px;
}
.content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.section {
  padding: 16px 20px;
}
.chart-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.page-footer {
  text-align: center;
  padding: 20px 0 8px;
}
@media (max-width: 900px) {
  .chart-row {
    grid-template-columns: 1fr;
  }
}
</style>
