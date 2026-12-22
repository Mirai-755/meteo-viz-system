<script setup lang="ts">
/**
 * 逐小时预报：横向滚动列表，展示未来 24 小时时刻、天气现象、温度与风力。
 */
import { getWeatherIcon } from '@/utils/weatherIcon'
import { fmtHour } from '@/utils/format'
import type { HourlyItem } from '@/types/weather'

defineProps<{ items: HourlyItem[] }>()
</script>

<template>
  <div class="hourly-panel">
    <div v-if="!items.length" class="empty muted">暂无逐小时预报数据</div>
    <div v-else class="hourly-scroll">
      <div v-for="(h, i) in items" :key="h.fxTime" class="hourly-item" :class="{ now: i === 0 }">
        <div class="hourly-time">{{ i === 0 ? '现在' : fmtHour(h.fxTime) }}</div>
        <el-icon class="hourly-icon" :size="24">
          <component :is="getWeatherIcon(h.text)" />
        </el-icon>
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
