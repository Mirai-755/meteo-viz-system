<script setup lang="ts">
/**
 * 逐日预报：未来 7 天列表，含白天/夜间天气、温度区间条、风向风力与降水量。
 */
import { computed } from 'vue'
import WeatherIcon from './WeatherIcon.vue'
import { fmtDateLabel, isToday } from '@/utils/format'
import { windDirAngle } from '@/utils/windDir'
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
          <span class="daily-phase">
            <WeatherIcon :text="d.textDay" mode="day" :size="20" />
            <span class="daily-text">{{ d.textDay }}</span>
          </span>
          <span class="daily-phase">
            <WeatherIcon :text="d.textNight" mode="night" :size="20" />
            <span class="daily-text">{{ d.textNight }}</span>
          </span>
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
          <svg
            class="wind-arrow"
            width="14"
            height="14"
            viewBox="0 0 16 16"
            aria-hidden="true"
            :style="{ transform: `rotate(${windDirAngle(d.windDirDay)}deg)` }"
          >
            <path
              d="M8 1 L14 13 L8 9 L2 13 Z"
              fill="currentColor"
              stroke="currentColor"
              stroke-width="1.3"
              stroke-linejoin="round"
            />
          </svg>
          <span>{{ d.windDirDay }} {{ d.windScaleDay }}级</span>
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
  grid-template-columns: 128px 168px 1fr 122px;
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
  white-space: nowrap;
}
.daily-weather {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px 14px;
}
.daily-phase {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #ffb03a;
}
.daily-text {
  color: var(--text-primary);
  font-size: 13px;
  white-space: nowrap;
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
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 2px 4px;
  font-size: 13px;
  color: var(--text-secondary);
  text-align: right;
}
.wind-arrow {
  flex-shrink: 0;
  color: #409eff;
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
  .daily-weather {
    flex-wrap: wrap;
  }
}
</style>
