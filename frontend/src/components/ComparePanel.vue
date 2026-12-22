<script setup lang="ts">
/**
 * 双城对比（F8 扩展）：选择对比城市，并排比较两个城市的核心实况要素。
 */
import { computed, ref } from 'vue'
import { useWeatherStore } from '@/stores/weather'
import { MOCK_CITIES } from '@/api/mock'
import { fmtWithUnit } from '@/utils/format'
import type { WeatherNow } from '@/types/weather'

const store = useWeatherStore()
const selectedId = ref('')

const options = computed(() => {
  const favs = store.favorites.map((f) => ({ id: f.id, name: f.name }))
  const rest = MOCK_CITIES.filter((c) => !favs.some((f) => f.id === c.id) && c.id !== store.city.id)
  return [...favs, ...rest].filter((o) => o.id !== store.city.id)
})

function onSelect(id: string) {
  const c = MOCK_CITIES.find((x) => x.id === id)
  if (c) store.setCompareCity(c)
}

interface Row {
  label: string
  a: string
  b: string
}

const rows = computed<Row[]>(() => {
  const a: WeatherNow | null = store.now
  const b = store.compareNow
  if (!a || !b) return []
  return [
    { label: '温度', a: fmtWithUnit(a.tempC, '℃'), b: fmtWithUnit(b.tempC, '℃') },
    { label: '体感温度', a: fmtWithUnit(a.feelsLikeC, '℃'), b: fmtWithUnit(b.feelsLikeC, '℃') },
    { label: '天气现象', a: a.text, b: b.text },
    { label: '相对湿度', a: fmtWithUnit(a.humidityPct, '%', 0), b: fmtWithUnit(b.humidityPct, '%', 0) },
    { label: '气压', a: fmtWithUnit(a.pressureHpa, 'hPa', 0), b: fmtWithUnit(b.pressureHpa, 'hPa', 0) },
    {
      label: '风速风向',
      a: `${a.windDir} ${a.windScale}级`,
      b: `${b.windDir} ${b.windScale}级`,
    },
    { label: '降水', a: fmtWithUnit(a.precipMm, 'mm'), b: fmtWithUnit(b.precipMm, 'mm') },
    { label: '能见度', a: fmtWithUnit(a.visKm, 'km'), b: fmtWithUnit(b.visKm, 'km') },
  ]
})
</script>

<template>
  <div class="compare-panel card">
    <div class="compare-head">
      <h3 class="section-title">双城对比</h3>
      <el-select
        v-model="selectedId"
        placeholder="选择对比城市"
        filterable
        clearable
        style="width: 200px"
        @change="onSelect"
        @clear="store.setCompareCity(null)"
      >
        <el-option v-for="o in options" :key="o.id" :label="o.name" :value="o.id" />
      </el-select>
    </div>

    <div v-if="!store.compareNow" class="compare-empty muted">
      从右侧选择城市后，将并排展示两城核心要素对比
    </div>

    <div v-else class="compare-body">
      <div class="compare-cols">
        <div class="compare-col">
          <div class="compare-city">{{ store.city.name }}</div>
        </div>
        <div class="compare-col">
          <div class="compare-city">{{ store.compareCity?.name }}</div>
        </div>
      </div>
      <div v-for="r in rows" :key="r.label" class="compare-row">
        <div class="compare-val">{{ r.a }}</div>
        <div class="compare-label">{{ r.label }}</div>
        <div class="compare-val">{{ r.b }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.compare-panel {
  padding: 16px 20px;
}
.compare-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.compare-head .section-title {
  margin: 0;
}
.compare-empty {
  padding: 20px 0;
  text-align: center;
}
.compare-cols {
  display: grid;
  grid-template-columns: 1fr 120px 1fr;
  gap: 8px;
  margin: 12px 0 4px;
}
.compare-col {
  text-align: center;
}
.compare-city {
  font-size: 16px;
  font-weight: 600;
}
.compare-row {
  display: grid;
  grid-template-columns: 1fr 120px 1fr;
  gap: 8px;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px dashed var(--border-color);
}
.compare-row:last-child {
  border-bottom: none;
}
.compare-val {
  text-align: center;
  font-weight: 600;
}
.compare-label {
  text-align: center;
  color: var(--text-secondary);
  font-size: 13px;
}
</style>
