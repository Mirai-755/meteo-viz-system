<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Search, Refresh, Star, StarFilled, Location } from '@element-plus/icons-vue'
import { useWeatherStore } from '@/stores/weather'
import type { CityInfo } from '@/types/weather'

const store = useWeatherStore()

const keyword = ref('')
const candidates = ref<CityInfo[]>([])
const showDropdown = ref(false)
const searching = ref(false)
const activeIndex = ref(-1)
const rootEl = ref<HTMLDivElement>()
let debounceTimer: number | undefined

const isFavorite = computed(() => store.isCurrentFavorite)

watch(keyword, (v) => {
  if (debounceTimer) window.clearTimeout(debounceTimer)
  const kw = v.trim()
  if (!kw) {
    candidates.value = []
    showDropdown.value = false
    return
  }
  debounceTimer = window.setTimeout(async () => {
    searching.value = true
    try {
      candidates.value = await store.searchCities(kw)
      showDropdown.value = true
      activeIndex.value = -1
      if (!candidates.value.length) ElMessage.info('未找到相关城市，请换个关键词试试')
    } finally {
      searching.value = false
    }
  }, 300)
})

function select(city: CityInfo) {
  keyword.value = ''
  candidates.value = []
  showDropdown.value = false
  activeIndex.value = -1
  store.loadCity(city)
}

function onKeydown(e: KeyboardEvent) {
  if (!showDropdown.value || !candidates.value.length) return
  const n = candidates.value.length
  if (e.key === 'ArrowDown') {
    activeIndex.value = (activeIndex.value + 1) % n
    e.preventDefault()
  } else if (e.key === 'ArrowUp') {
    activeIndex.value = (activeIndex.value - 1 + n) % n
    e.preventDefault()
  } else if (e.key === 'Enter') {
    if (activeIndex.value >= 0) select(candidates.value[activeIndex.value])
  } else if (e.key === 'Escape') {
    showDropdown.value = false
  }
}

function onClickOutside(e: MouseEvent) {
  if (rootEl.value && !rootEl.value.contains(e.target as Node)) showDropdown.value = false
}

onMounted(() => document.addEventListener('click', onClickOutside))
onBeforeUnmount(() => {
  document.removeEventListener('click', onClickOutside)
  if (debounceTimer) window.clearTimeout(debounceTimer)
})
</script>

<template>
  <div ref="rootEl" class="search-bar">
    <div class="brand">
      <span class="brand-dot" />
      <span class="brand-name">气象要素可视化系统</span>
    </div>

    <div class="search-box">
      <el-input
        v-model="keyword"
        placeholder="搜索城市，如：杭州 / 北京"
        :prefix-icon="Search"
        clearable
        @keydown="onKeydown"
      />
      <transition name="el-fade-in">
        <div v-if="showDropdown" class="candidate-panel">
          <div v-if="searching" class="candidate-loading">搜索中…</div>
          <template v-else>
            <div
              v-for="(c, i) in candidates"
              :key="c.id"
              class="candidate-item"
              :class="{ active: i === activeIndex }"
              @mouseenter="activeIndex = i"
              @mousedown.prevent="select(c)"
            >
              <el-icon><Location /></el-icon>
              <span class="candidate-name">{{ c.name }}</span>
              <span class="candidate-admin">{{ c.adm1 }} · {{ c.adm2 }}</span>
            </div>
          </template>
        </div>
      </transition>
    </div>

    <div class="actions">
      <el-dropdown v-if="store.favorites.length" trigger="click" @command="(c: CityInfo) => store.loadCity(c)">
        <el-button text>
          <el-icon><StarFilled /></el-icon>
          收藏（{{ store.favorites.length }}）
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-for="f in store.favorites" :key="f.id" :command="({ id: f.id, name: f.name, adm1: f.adm1, adm2: f.adm2, lat: 0, lon: 0 })">
              {{ f.name }} <span class="muted">{{ f.adm1 }}</span>
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>

      <el-tooltip :content="isFavorite ? '取消收藏' : '收藏当前城市'" placement="bottom">
        <el-button text circle @click="store.toggleFavorite(store.city)">
          <el-icon :color="isFavorite ? '#f7ba2a' : ''">
            <StarFilled v-if="isFavorite" />
            <Star v-else />
          </el-icon>
        </el-button>
      </el-tooltip>

      <el-tooltip content="刷新实况" placement="bottom">
        <el-button text circle :loading="store.refreshing" @click="store.refreshNow()">
          <el-icon v-if="!store.refreshing"><Refresh /></el-icon>
        </el-button>
      </el-tooltip>
    </div>
  </div>
</template>

<style scoped>
.search-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 16px;
  background: var(--card-bg);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  position: relative;
  z-index: 20;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.brand-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: linear-gradient(135deg, #409eff, #67c23a);
}
.brand-name {
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
}
.search-box {
  flex: 1;
  max-width: 460px;
  position: relative;
}
.candidate-panel {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
  max-height: 320px;
  overflow-y: auto;
  padding: 4px;
}
.candidate-loading {
  padding: 12px;
  color: var(--text-secondary);
  font-size: 13px;
  text-align: center;
}
.candidate-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 6px;
  cursor: pointer;
  color: var(--text-primary);
}
.candidate-item:hover,
.candidate-item.active {
  background: #ecf5ff;
}
.candidate-name {
  font-weight: 600;
}
.candidate-admin {
  color: var(--text-secondary);
  font-size: 12px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}
@media (max-width: 900px) {
  .brand-name {
    display: none;
  }
}
</style>
