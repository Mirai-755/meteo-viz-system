<script setup lang="ts">
/**
 * 详细预报侧边面板：收纳实况卡片、要素趋势、降水/风况、逐小时/逐日预报。
 * 从悬浮标签点击「查看详细预报」打开，可关闭。
 */
import { computed, ref } from 'vue'
import { Close } from '@element-plus/icons-vue'
import { useWeatherStore } from '@/stores/weather'
import NowCard from './NowCard.vue'
import TrendChart from './TrendChart.vue'
import RainChart from './RainChart.vue'
import WindChart from './WindChart.vue'
import HourlyPanel from './HourlyPanel.vue'
import DailyPanel from './DailyPanel.vue'

const emit = defineEmits<{
  (e: 'close'): void
}>()

const store = useWeatherStore()
const forecastTab = ref('hourly')

// 详情顶部实况预览：优先用详情接口数据，未返回时用地图总览兜底，
// 保证与地图小卡片（同为 overview 数据源）的预览信息一致、即时可见。
const previewNow = computed(() => store.now ?? store.overviewOf(store.city.id) ?? null)

// 今日日出日落（取逐日预报首条），供实况图标按当地日出日落判断昼夜
const todaySun = computed(() => {
  const d = store.daily[0]
  return d ? { sunrise: d.sunrise, sunset: d.sunset } : { sunrise: '', sunset: '' }
})

function retry() {
  store.loadCity(store.city)
}
</script>

<template>
  <div class="detail-mask" @click.self="emit('close')">
    <div class="detail-panel">
      <div class="detail-head">
        <div class="detail-title">
          <span class="dot" />
          详细预报 · {{ store.city.name }}
        </div>
        <button class="detail-close" title="关闭" @click="emit('close')">
          <el-icon><Close /></el-icon>
        </button>
      </div>

      <div v-if="store.error" class="detail-error">
        <span>{{ store.error }}</span>
        <el-button size="small" type="primary" link @click="retry">重试</el-button>
      </div>

      <div v-loading="store.loading" class="detail-body">
        <NowCard
          v-if="previewNow"
          :city-name="store.city.name"
          :now="previewNow"
          :temp-max="store.tempRange24h.max"
          :temp-min="store.tempRange24h.min"
          :refreshing="store.refreshing"
          :sunrise="todaySun.sunrise"
          :sunset="todaySun.sunset"
        />

        <div class="card section">
          <h3 class="section-title">天气预报</h3>
          <el-tabs v-model="forecastTab">
            <el-tab-pane label="逐小时预报" name="hourly">
              <HourlyPanel :items="store.hourly" :daily="store.daily" />
            </el-tab-pane>
            <el-tab-pane label="逐日预报（7 天）" name="daily">
              <DailyPanel :items="store.daily" />
            </el-tab-pane>
          </el-tabs>
        </div>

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
      </div>
    </div>
  </div>
</template>

<style scoped>
.detail-mask {
  position: absolute;
  inset: 0;
  /* 需高于 topbar(1000) 与 Leaflet 地图，确保详情面板显示在所有浮层之上 */
  z-index: 1200;
  background: rgba(15, 23, 42, 0.32);
  display: flex;
  justify-content: flex-end;
}
.detail-panel {
  width: min(680px, 92vw);
  height: 100%;
  background: #f3f5f9;
  box-shadow: -6px 0 24px rgba(0, 0, 0, 0.18);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: slide-in 0.25s ease;
}
@keyframes slide-in {
  from {
    transform: translateX(40px);
    opacity: 0;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
}
.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  background: #ffffff;
  border-bottom: 1px solid #ebeef5;
  flex-shrink: 0;
}
.detail-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
  color: #303133;
}
.detail-title .dot {
  width: 6px;
  height: 16px;
  border-radius: 3px;
  background: #409eff;
}
.detail-close {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: #f1f5f9;
  color: #64748b;
  cursor: pointer;
}
.detail-close:hover {
  background: #e2e8f0;
  color: #1e293b;
}
.detail-error {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 18px;
  background: #fdf6ec;
  color: #b88230;
  font-size: 13px;
  flex-shrink: 0;
}
.detail-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* 防止列式 flex 容器压缩子项高度：.now-card 设了 overflow:hidden，其 min-height:auto 会归零，
   内容超出时被压成 0 高度不可见；这里禁止收缩，改为靠容器滚动展示完整内容 */
.detail-body > * {
  flex-shrink: 0;
}
.card {
  background: #ffffff;
  border-radius: 10px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.05);
}
.section {
  padding: 16px 20px;
}
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  font-size: 16px;
  font-weight: 600;
  color: #303133;
}
.section-title::before {
  content: '';
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: #409eff;
}
.chart-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
}
</style>
