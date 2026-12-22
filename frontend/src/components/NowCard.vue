<script setup lang="ts">
import { computed } from 'vue'
import type { WeatherNow } from '@/types/weather'
import WeatherIcon from './WeatherIcon.vue'
import { fmtWithUnit, fmtShortTime, kmh2ms } from '@/utils/format'

const props = defineProps<{
  cityName: string
  now: WeatherNow
  tempMax: number | null
  tempMin: number | null
  refreshing: boolean
  /** 日出时间（当地时间 HH:mm），用于实况图标按日出日落判断昼夜 */
  sunrise?: string
  /** 日落时间（当地时间 HH:mm） */
  sunset?: string
}>()

const cards = computed(() => [
  {
    icon: 'MostlyCloudy',
    label: '相对湿度',
    value: fmtWithUnit(props.now.humidityPct, '%', 0),
    sub: '',
  },
  {
    icon: 'Odometer',
    label: '气压',
    value: fmtWithUnit(props.now.pressureHpa, 'hPa', 0),
    sub: '',
  },
  {
    icon: 'WindPower',
    label: '风速风向',
    value: `${props.now.windDir} ${props.now.windScale}级`,
    sub: `${fmtWithUnit(props.now.windSpeedKmh, 'km/h', 1)} · ${fmtWithUnit(kmh2ms(props.now.windSpeedKmh), 'm/s', 1)}`,
  },
  {
    icon: 'Drizzling',
    label: '当前降水',
    value: fmtWithUnit(props.now.precipMm, 'mm', 1),
    sub: '',
  },
  {
    icon: 'View',
    label: '能见度',
    value: fmtWithUnit(props.now.visKm, 'km', 1),
    sub: '',
  },
  {
    icon: 'Sunny',
    label: '体感温度',
    value: fmtWithUnit(props.now.feelsLikeC, '℃', 1),
    sub: '',
  },
])
</script>

<template>
  <div class="now-card card">
    <div class="now-main">
      <div class="now-city">
        <span class="now-city-name">{{ cityName }}</span>
        <span v-if="refreshing" class="refreshing-tag">更新中…</span>
      </div>
      <div class="now-body">
        <WeatherIcon class="now-icon" :text="now.text" :sunrise="sunrise" :sunset="sunset" :size="72" />
        <div class="now-temp-block">
          <span class="now-temp">{{ now.tempC.toFixed(1) }}</span>
          <span class="now-temp-unit">℃</span>
        </div>
        <div class="now-info">
          <div class="now-text">{{ now.text }}</div>
          
        </div>
      </div>
      <div class="now-sub">
            <template v-if="tempMax !== null && tempMin !== null">
              {{ tempMin.toFixed(0) }}℃ ~ {{ tempMax.toFixed(0) }}℃
            </template>
      </div>
      <div class="now-update">更新于 {{ fmtShortTime(now.updateTime) }}</div>
    </div>

    <div class="now-grid">
      <div v-for="c in cards" :key="c.label" class="now-item">
        <el-icon class="now-item-icon" :size="22"><component :is="c.icon" /></el-icon>
        <div class="now-item-body">
          <div class="now-item-label">{{ c.label }}</div>
          <div class="now-item-value">{{ c.value }}</div>
          <div v-if="c.sub" class="now-item-sub">{{ c.sub }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.now-card {
  display: flex;
  gap: 0;
  overflow: hidden;
}
.now-main {
  flex: 1;
  padding: 20px 24px;
  background: linear-gradient(135deg, #e8f3ff 0%, #f5faff 100%);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.now-city {
  display: flex;
  align-items: center;
  gap: 8px;
}
.now-city-name {
  font-size: 18px;
  font-weight: 600;
}
.refreshing-tag {
  font-size: 12px;
  color: var(--primary);
  background: #ecf5ff;
  padding: 1px 8px;
  border-radius: 10px;
}
.now-body {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 12px 0;
}
.now-icon {
  color: #ffb03a;
  flex-shrink: 0;
}
.now-temp-block {
  display: flex;
  align-items: flex-start;
}
.now-temp {
  font-size: 60px;
  font-weight: 700;
  line-height: 1;
  color: #303133;
}
.now-temp-unit {
  font-size: 22px;
  margin-top: 4px;
  color: #606266;
}
.now-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.now-text {
  font-size: 18px;
  font-weight: 600;
}
.now-sub {
  font-size: 18px;
  color: var(--text-secondary);
}
.now-update {
  font-size: 12px;
  color: var(--text-secondary);
}
.now-grid {
  flex: 1.3;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1px;
  background: var(--border-color);
  padding: 0;
}
.now-item {
  background: #fff;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
}
.now-item-icon {
  color: var(--primary);
  flex-shrink: 0;
}
.now-item-body {
  min-width: 0;
}
.now-item-label {
  font-size: 12px;
  color: var(--text-secondary);
}
.now-item-value {
  font-size: 18px;
  font-weight: 600;
  white-space: nowrap;
}
.now-item-sub {
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
}
@media (max-width: 900px) {
  .now-card {
    flex-direction: column;
  }
  .now-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .now-temp {
    font-size: 48px;
  }
}
</style>
