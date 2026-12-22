<script setup lang="ts">
/**
 * 逐小时预报：横向滚动列表，展示未来 24 小时时刻、天气现象、温度与风力。
 */
import WeatherIcon from './WeatherIcon.vue'
import { fmtHour } from '@/utils/format'
import type { DailyItem, HourlyItem } from '@/types/weather'

const props = defineProps<{
  items: HourlyItem[]
  /** 逐日预报（含日出日落），用于按当地日出日落时间判断每个小时的昼夜 */
  daily?: DailyItem[]
}>()

/** 由预报时刻定位当天的日出日落（HH:mm）；找不到则返回空串，图标回退固定 6:00–18:00 */
function daySunOf(fxTime: string): { sunrise: string; sunset: string } {
  if (!props.daily?.length) return { sunrise: '', sunset: '' }
  const date = fxTime.slice(0, 10)
  const d = props.daily.find((x) => x.fxDate === date)
  return d ? { sunrise: d.sunrise, sunset: d.sunset } : { sunrise: '', sunset: '' }
}
</script>

<template>
  <div class="hourly-panel">
    <div v-if="!items.length" class="empty muted">暂无逐小时预报数据</div>
    <div v-else class="hourly-scroll">
      <div v-for="(h, i) in items" :key="h.fxTime" class="hourly-item" :class="{ now: i === 0 }">
        <div class="hourly-time">{{ i === 0 ? '现在' : fmtHour(h.fxTime) }}</div>
        <WeatherIcon
          class="hourly-icon"
          :text="h.text"
          :time="h.fxTime"
          :sunrise="daySunOf(h.fxTime).sunrise"
          :sunset="daySunOf(h.fxTime).sunset"
          :size="24"
        />
        <div class="hourly-text">{{ h.text }}</div>
        <div class="hourly-temp">{{ h.tempC.toFixed(0) }}°</div>
        <div class="hourly-wind">{{ h.windDir }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hourly-scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 8px;
}
.hourly-item {
  flex: 0 0 84px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 6px;
  border-radius: 8px;
  background: #f7f9fc;
  transition: background 0.2s;
}
.hourly-item:hover {
  background: #eef4fc;
}
.hourly-item.now {
  background: #ecf5ff;
  box-shadow: inset 0 0 0 1px #b3d8ff;
}
.hourly-time {
  font-size: 12px;
  color: var(--text-secondary);
}
.hourly-icon {
  color: #ffb03a;
}
.hourly-text {
  font-size: 12px;
  white-space: nowrap;
}
.hourly-temp {
  font-size: 16px;
  font-weight: 600;
}
.hourly-wind {
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
}
.empty {
  padding: 24px;
  text-align: center;
}
</style>
