<script setup lang="ts">
/**
 * 逐日预报：未来 7 天列表，含白天/夜间天气、温度区间条、风向风力与降水量。
 */
import { computed } from 'vue'
import { getWeatherIcon } from '@/utils/weatherIcon'
import { fmtDateLabel, isToday } from '@/utils/format'
import type { DailyItem } from '@/types/weather'

const props = defineProps<{ items: DailyItem[] }>()

/** 7 天温度全局范围，用于区间条归一化 */
const range = computed(() => {
  const all = props.items.flatMap((d) => [d.tempMinC, d.tempMaxC])
  if (!all.length) return { min: 0, max: 40 }
  return { min: Math.min(...all), max: Math.max(...all) }
})

function barStyle(d: DailyItem) {
  const span = range.value.max - range.value.min || 1
  const left = ((d.tempMinC - range.value.min) / span) * 100
  const width = ((d.tempMaxC - d.tempMinC) / span) * 100
  return { left: `${left}%`, width: `${Math.max(width, 8)}%` }
}

function dateLabel(date: string): string {
  return isToday(date) ? '今天' : fmtDateLabel(date)
}
</script>

<template>
  <div class="daily-panel">
    <div v-if="!items.length" class="empty muted">暂无逐日预报数据</div>
    <div v-else class="daily-list">
      <div v-for="d in items" :key="d.fxDate" class="daily-row">
        <div class="daily-date">{{ dateLabel(d.fxDate) }}</div>
        <div class="daily-weather">
          <el-icon :size="22"><component :is="getWeatherIcon(d.textDay)" /></el-icon>
          <span class="daily-text">{{ d.textDay }} / {{ d.textNight }}</span>
        </div>
        <div class="daily-tempbar">
          <div class="tempbar-track">
            <div class="tempbar-fill" :style="barStyle(d)" />
          </div>
          <div class="tempbar-labels">
            <span class="muted">{{ d.tempMinC.toFixed(0) }}°</span>
            <span class="muted">{{ d.tempMaxC.toFixed(0) }}°</span>
          </div>
        </div>
        <div class="daily-wind">
          {{ d.windDirDay }} {{ d.windScaleDay }}级
          <span v-if="d.precipMm > 0" class="daily-precip">· 降水 {{ d.precipMm }}mm</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.daily-list {
  display: flex;
  flex-direction: column;
}
.daily-row {
  display: grid;
  grid-template-columns: 96px 1fr 180px 1fr;
  align-items: center;
  gap: 16px;
  padding: 12px 4px;
  border-bottom: 1px solid var(--border-color);
}
.daily-row:last-child {
  border-bottom: none;
}
.daily-date {
  font-weight: 600;
}
.daily-weather {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #ffb03a;
}
.daily-text {
  color: var(--text-primary);
  font-size: 13px;
}
.daily-tempbar {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.tempbar-track {
  position: relative;
  height: 8px;
  border-radius: 4px;
  background: linear-gradient(90deg, #7ec8ff, #ffd27e, #ff8a80);
}
.tempbar-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  background: #fff;
  border: 2px solid #409eff;
  border-radius: 4px;
  box-sizing: border-box;
}
.tempbar-labels {
  display: flex;
  justify-content: space-between;
}
.daily-wind {
  font-size: 13px;
  color: var(--text-secondary);
  text-align: right;
}
.daily-precip {
  color: #409eff;
}
.empty {
  padding: 24px;
  text-align: center;
}
@media (max-width: 900px) {
  .daily-row {
    grid-template-columns: 72px 1fr 120px;
  }
  .daily-wind {
    display: none;
  }
}
</style>
