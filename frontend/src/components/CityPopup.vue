<script setup lang="ts">
/**
 * 悬浮天气标签：点击地图城市后浮现，可点击右上角 × 关闭，可进入详细预报。
 */
import { computed } from 'vue'
import { Close, ArrowRight } from '@element-plus/icons-vue'
import type { CityInfo, WeatherNow } from '@/types/weather'
import { getWeatherIcon } from '@/utils/weatherIcon'
import { fmtWithUnit } from '@/utils/format'

const props = defineProps<{
  city: CityInfo
  now: WeatherNow | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'detail'): void
}>()

const weatherIcon = computed(() => getWeatherIcon(props.now?.text ?? ''))
</script>

<template>
  <div class="city-popup">
    <button class="popup-close" title="关闭" @click="emit('close')">
      <el-icon><Close /></el-icon>
    </button>

    <template v-if="now">
      <div class="popup-head">
        <div class="popup-city">{{ city.name }}</div>
        <div class="popup-text">{{ now.text }}</div>
      </div>

      <div class="popup-main">
        <el-icon class="popup-icon" :size="44"><component :is="weatherIcon" /></el-icon>
        <div class="popup-temp">{{ now.tempC.toFixed(1) }}<span class="popup-unit">℃</span></div>
        <div class="popup-feel">体感 {{ now.feelsLikeC.toFixed(1) }}℃</div>
      </div>

      <div class="popup-stats">
        <div class="stat">
          <div class="stat-label">湿度</div>
          <div class="stat-val">{{ fmtWithUnit(now.humidityPct, '%', 0) }}</div>
        </div>
        <div class="stat">
          <div class="stat-label">风</div>
          <div class="stat-val">{{ now.windDir }} {{ now.windScale }}级</div>
        </div>
        <div class="stat">
          <div class="stat-label">气压</div>
          <div class="stat-val">{{ fmtWithUnit(now.pressureHpa, 'hPa', 0) }}</div>
        </div>
        <div class="stat">
          <div class="stat-label">降水</div>
          <div class="stat-val">{{ fmtWithUnit(now.precipMm, 'mm', 1) }}</div>
        </div>
      </div>

      <button class="popup-detail" @click="emit('detail')">
        查看详细预报
        <el-icon><ArrowRight /></el-icon>
      </button>
    </template>

    <div v-else class="popup-loading">加载中…</div>
  </div>
</template>

<style scoped>
.city-popup {
  position: relative;
  width: 320px;
  max-width: calc(100vw - 32px);
  padding: 16px 18px;
  background: rgba(255, 255, 255, 0.96);
  border-radius: 14px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16);
  backdrop-filter: blur(8px);
}
.popup-close {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: #f1f5f9;
  color: #64748b;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.popup-close:hover {
  background: #e2e8f0;
  color: #1e293b;
}
.popup-head {
  padding-right: 24px;
}
.popup-city {
  font-size: 20px;
  font-weight: 700;
  color: #1e293b;
}
.popup-text {
  font-size: 13px;
  color: #64748b;
  margin-top: 2px;
}
.popup-main {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0;
}
.popup-icon {
  color: #f59e0b;
  flex-shrink: 0;
}
.popup-temp {
  font-size: 40px;
  font-weight: 700;
  line-height: 1;
  color: #1e293b;
}
.popup-unit {
  font-size: 20px;
  margin-left: 2px;
  color: #475569;
}
.popup-feel {
  font-size: 12px;
  color: #64748b;
  margin-left: auto;
}
.popup-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.stat {
  background: #f8fafc;
  border-radius: 8px;
  padding: 8px 6px;
  text-align: center;
}
.stat-label {
  font-size: 11px;
  color: #94a3b8;
}
.stat-val {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin-top: 2px;
  white-space: nowrap;
}
.popup-detail {
  width: 100%;
  margin-top: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 0;
  border: none;
  border-radius: 8px;
  background: #1e293b;
  color: #ffffff;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s;
}
.popup-detail:hover {
  background: #334155;
}
.popup-loading {
  padding: 20px 0;
  text-align: center;
  color: #94a3b8;
  font-size: 13px;
}
</style>
