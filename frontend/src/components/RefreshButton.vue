<script setup lang="ts">
/**
 * 刷新按钮：点击实时刷新全国总览与当前城市详情。
 * 带 60 秒冷却，冷却期间禁用并显示倒计时，避免高频请求。
 */
import { onBeforeUnmount, ref } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import { useWeatherStore } from '@/stores/weather'

const store = useWeatherStore()

const COOLDOWN_SECONDS = 60
const cooldown = ref(0)
const refreshing = ref(false)
let timer: number | undefined

async function refresh() {
  if (cooldown.value > 0 || refreshing.value) return
  refreshing.value = true
  try {
    await store.refreshAll()
  } finally {
    refreshing.value = false
  }
  cooldown.value = COOLDOWN_SECONDS
  timer = window.setInterval(() => {
    cooldown.value -= 1
    if (cooldown.value <= 0) {
      window.clearInterval(timer)
      timer = undefined
    }
  }, 1000)
}

onBeforeUnmount(() => {
  if (timer !== undefined) window.clearInterval(timer)
})
</script>

<template>
  <button
    class="refresh-btn"
    :class="{ spinning: refreshing }"
    :disabled="cooldown > 0 || refreshing"
    :title="cooldown > 0 ? `刷新冷却中，${cooldown}s 后可再次刷新` : '刷新天气数据'"
    @click="refresh"
  >
    <el-icon class="refresh-icon" :size="18"><Refresh /></el-icon>
    <span v-if="cooldown > 0" class="cd">{{ cooldown }}s</span>
  </button>
</template>

<style scoped>
.refresh-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 46px;
  height: 42px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: #334155;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
  backdrop-filter: blur(8px);
  cursor: pointer;
  font-size: 13px;
  transition: background 0.15s, color 0.15s;
}
.refresh-btn:hover:not(:disabled) {
  background: #ffffff;
  color: #1e293b;
}
.refresh-btn:disabled {
  cursor: not-allowed;
  color: #94a3b8;
}
.refresh-icon {
  transition: transform 0.6s linear;
}
.refresh-btn.spinning .refresh-icon {
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.cd {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: #64748b;
}
</style>
