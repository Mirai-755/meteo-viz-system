<script setup lang="ts">
/**
 * 顶部要素选择条：在地图上切换要着色的气象要素（温度/湿度/气压/风速/降水/能见度），
 * 末尾提供「无」用于关闭所有可视化着色。
 */
import { MAP_ELEMENTS } from '@/config/mapVisual'
import type { MapElementKey } from '@/config/elements'

defineProps<{ modelValue: MapElementKey }>()
const emit = defineEmits<{
  (e: 'update:modelValue', key: MapElementKey): void
}>()

function select(key: MapElementKey) {
  emit('update:modelValue', key)
}
</script>

<template>
  <div class="selector">
    <button
      v-for="e in MAP_ELEMENTS"
      :key="e.key"
      class="sel-btn"
      :class="{ active: e.key === modelValue }"
      @click="select(e.key)"
    >
      <el-icon class="sel-icon"><component :is="e.icon" /></el-icon>
      <span class="sel-label">{{ e.label }}</span>
    </button>

    <span class="sel-divider" aria-hidden="true" />

    <button
      class="sel-btn"
      :class="{ active: modelValue === 'none' }"
      title="关闭所有可视化"
      @click="select('none')"
    >
      <el-icon class="sel-icon"><component :is="'Hide'" /></el-icon>
      <span class="sel-label">无</span>
    </button>
  </div>
</template>

<style scoped>
.selector {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 999px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
  backdrop-filter: blur(8px);
}
.sel-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: #475569;
  font-size: 14px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}
.sel-btn:hover {
  background: #f1f5f9;
}
.sel-btn.active {
  background: #1e293b;
  color: #ffffff;
  font-weight: 600;
}
.sel-icon {
  font-size: 15px;
}
.sel-divider {
  width: 1px;
  height: 20px;
  margin: 0 2px;
  background: #e2e8f0;
  flex-shrink: 0;
}
.sel-label {
  line-height: 1;
}
@media (max-width: 760px) {
  .sel-label {
    display: none;
  }
  .sel-btn {
    padding: 9px 12px;
  }
}
</style>
