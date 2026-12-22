<script setup lang="ts">
/**
 * 天气图标：根据天气现象文字渲染对应的内置 SVG 图标。
 * 覆盖 晴/多云/阴/雨/暴雨/雷/雪/暴雪/雨夹雪/雾/霾/沙尘/大风 等常见天气，
 * 并支持白天/夜间两种表现（晴夜→月亮，多云夜→月亮+云）。
 * 自带配色，不依赖父级 color；尺寸由 size 控制。
 */
import { computed } from 'vue'
import { classifyWeather, type WeatherKind } from '@/utils/weatherIcon'

const props = withDefaults(
  defineProps<{
    /** 天气现象文字，如「晴」「多云」「雷阵雨」 */
    text?: string
    /** 图标尺寸（px） */
    size?: number
    /** 白天/夜间：auto 依据当前小时(6:00–18:00 视为白天)自动判断 */
    mode?: 'auto' | 'day' | 'night'
    /** 具体时间（ISO 8601）：mode 为 auto 时按该时间的本地小时判断昼夜，缺省用当前时间 */
    time?: string
    /** 日出时间（当地时间 HH:mm）：提供后按日出日落判断昼夜 */
    sunrise?: string
    /** 日落时间（当地时间 HH:mm）：提供后按日出日落判断昼夜 */
    sunset?: string
  }>(),
  {
    text: '',
    size: 24,
    mode: 'auto',
    time: '',
    sunrise: '',
    sunset: '',
  },
)

const kind = computed<WeatherKind>(() => classifyWeather(props.text ?? ''))

const isNight = computed<boolean>(() => {
  if (props.mode === 'night') return true
  if (props.mode === 'day') return false
  const base = props.time ? new Date(props.time) : new Date()
  const hhmm = `${String(base.getHours()).padStart(2, '0')}:${String(base.getMinutes()).padStart(2, '0')}`
  // 优先按当地日出日落时间判断，否则回退到固定 6:00–18:00
  if (props.sunrise && props.sunset) {
    return hhmm < props.sunrise || hhmm >= props.sunset
  }
  return base.getHours() < 6 || base.getHours() >= 18
})
</script>

<template>
  <svg
    class="weather-icon"
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    role="img"
    :aria-label="text || '天气'"
  >
    <!-- 晴 · 白天：太阳 -->
    <g v-if="kind === 'sunny' && !isNight">
      <g stroke="#FFC107" stroke-width="3" stroke-linecap="round">
        <line x1="32" y1="6" x2="32" y2="13" />
        <line x1="32" y1="51" x2="32" y2="58" />
        <line x1="6" y1="32" x2="13" y2="32" />
        <line x1="51" y1="32" x2="58" y2="32" />
        <line x1="13.6" y1="13.6" x2="18.6" y2="18.6" />
        <line x1="45.4" y1="45.4" x2="50.4" y2="50.4" />
        <line x1="13.6" y1="50.4" x2="18.6" y2="45.4" />
        <line x1="45.4" y1="18.6" x2="50.4" y2="13.6" />
      </g>
      <circle cx="32" cy="32" r="15" fill="#FFB300" />
      <circle cx="32" cy="32" r="10.5" fill="#FFCA28" />
    </g>

    <!-- 晴 · 夜间：月亮 + 星 -->
    <g v-else-if="kind === 'sunny'">
      <g transform="translate(8 8) scale(2)">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="#FFD54F" />
      </g>
      <circle cx="14" cy="16" r="1.6" fill="#FFE082" />
      <circle cx="50" cy="26" r="1.4" fill="#FFE082" />
      <circle cx="16" cy="40" r="1.2" fill="#FFF3B0" />
    </g>

    <!-- 多云 · 白天：太阳 + 云 -->
    <g v-else-if="kind === 'partly' && !isNight">
      <g stroke="#FFC107" stroke-width="2.6" stroke-linecap="round">
        <line x1="42" y1="6" x2="42" y2="11" />
        <line x1="42" y1="33" x2="42" y2="38" />
        <line x1="26" y1="20" x2="31" y2="20" />
        <line x1="53" y1="20" x2="58" y2="20" />
        <line x1="30.7" y1="8.7" x2="34.2" y2="12.2" />
        <line x1="49.8" y1="27.8" x2="53.3" y2="31.3" />
      </g>
      <circle cx="42" cy="20" r="9" fill="#FFB300" />
      <circle cx="42" cy="20" r="6.4" fill="#FFCA28" />
      <g fill="#B0BEC5">
        <circle cx="23" cy="35" r="10" />
        <circle cx="35" cy="30" r="13" />
        <circle cx="46" cy="36" r="8" />
        <rect x="17" y="34" width="33" height="13" rx="6.5" />
      </g>
    </g>

    <!-- 多云 · 夜间：月亮 + 云 -->
    <g v-else-if="kind === 'partly'">
      <g transform="translate(43 7) scale(0.72)">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="#FFD54F" />
      </g>
      <circle cx="52" cy="14" r="1.3" fill="#FFE082" />
      <g fill="#B0BEC5">
        <circle cx="23" cy="35" r="10" />
        <circle cx="35" cy="30" r="13" />
        <circle cx="46" cy="36" r="8" />
        <rect x="17" y="34" width="33" height="13" rx="6.5" />
      </g>
    </g>

    <!-- 阴：纯云（略深） -->
    <g v-else-if="kind === 'overcast'">
      <g fill="#90A4AE">
        <circle cx="21" cy="36" r="10" />
        <circle cx="33" cy="30" r="13" />
        <circle cx="45" cy="36" r="8" />
        <rect x="15" y="34" width="34" height="13" rx="6.5" />
      </g>
    </g>

    <!-- 雨：云 + 雨滴 -->
    <g v-else-if="kind === 'rain'">
      <g fill="#78909C">
        <circle cx="23" cy="34" r="10" />
        <circle cx="35" cy="29" r="13" />
        <circle cx="46" cy="35" r="8" />
        <rect x="17" y="33" width="33" height="13" rx="6.5" />
      </g>
      <g stroke="#4FC3F7" stroke-width="3.4" stroke-linecap="round">
        <line x1="26" y1="49" x2="22" y2="57" />
        <line x1="35" y1="49" x2="31" y2="57" />
        <line x1="44" y1="49" x2="40" y2="57" />
      </g>
    </g>

    <!-- 暴雨：深云 + 密集雨滴 -->
    <g v-else-if="kind === 'heavyRain'">
      <g fill="#607D8B">
        <circle cx="23" cy="34" r="10" />
        <circle cx="35" cy="29" r="13" />
        <circle cx="46" cy="35" r="8" />
        <rect x="17" y="33" width="33" height="13" rx="6.5" />
      </g>
      <g stroke="#29B6F6" stroke-width="3.6" stroke-linecap="round">
        <line x1="22" y1="49" x2="18" y2="58" />
        <line x1="31" y1="49" x2="27" y2="58" />
        <line x1="40" y1="49" x2="36" y2="58" />
        <line x1="49" y1="49" x2="45" y2="58" />
      </g>
    </g>

    <!-- 雷：深云 + 闪电 -->
    <g v-else-if="kind === 'thunder'">
      <g fill="#607D8B">
        <circle cx="23" cy="34" r="10" />
        <circle cx="35" cy="29" r="13" />
        <circle cx="46" cy="35" r="8" />
        <rect x="17" y="33" width="33" height="13" rx="6.5" />
      </g>
      <path
        d="M36 46 L27 55 L31 55 L28 62 L41 50 L36 50 L40 46 Z"
        fill="#FFD600"
        stroke="#F5A623"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
    </g>

    <!-- 雪：云 + 雪花 -->
    <g v-else-if="kind === 'snow'">
      <g fill="#78909C">
        <circle cx="23" cy="34" r="10" />
        <circle cx="35" cy="29" r="13" />
        <circle cx="46" cy="35" r="8" />
        <rect x="17" y="33" width="33" height="13" rx="6.5" />
      </g>
      <g stroke="#4FC3F7" stroke-width="2.4" stroke-linecap="round">
        <g>
          <line x1="25" y1="48" x2="25" y2="56" />
          <line x1="21" y1="52" x2="29" y2="52" />
          <line x1="22" y1="49.2" x2="28" y2="54.8" />
          <line x1="28" y1="49.2" x2="22" y2="54.8" />
        </g>
        <g>
          <line x1="38" y1="47" x2="38" y2="55" />
          <line x1="34" y1="51" x2="42" y2="51" />
          <line x1="35" y1="48.2" x2="41" y2="53.8" />
          <line x1="41" y1="48.2" x2="35" y2="53.8" />
        </g>
      </g>
    </g>

    <!-- 暴雪：深云 + 密集雪花 -->
    <g v-else-if="kind === 'heavySnow'">
      <g fill="#607D8B">
        <circle cx="23" cy="34" r="10" />
        <circle cx="35" cy="29" r="13" />
        <circle cx="46" cy="35" r="8" />
        <rect x="17" y="33" width="33" height="13" rx="6.5" />
      </g>
      <g stroke="#4FC3F7" stroke-width="2.4" stroke-linecap="round">
        <g>
          <line x1="20" y1="48" x2="20" y2="55" />
          <line x1="17" y1="51.5" x2="23" y2="51.5" />
          <line x1="17.9" y1="49.4" x2="22.1" y2="53.6" />
          <line x1="22.1" y1="49.4" x2="17.9" y2="53.6" />
        </g>
        <g>
          <line x1="31" y1="48" x2="31" y2="56" />
          <line x1="27" y1="52" x2="35" y2="52" />
          <line x1="28" y1="49.2" x2="34" y2="54.8" />
          <line x1="34" y1="49.2" x2="28" y2="54.8" />
        </g>
        <g>
          <line x1="43" y1="47" x2="43" y2="55" />
          <line x1="39" y1="51" x2="47" y2="51" />
          <line x1="40" y1="48.2" x2="46" y2="53.8" />
          <line x1="46" y1="48.2" x2="40" y2="53.8" />
        </g>
      </g>
    </g>

    <!-- 雨夹雪：云 + 雨滴 + 雪花 -->
    <g v-else-if="kind === 'sleet'">
      <g fill="#78909C">
        <circle cx="23" cy="34" r="10" />
        <circle cx="35" cy="29" r="13" />
        <circle cx="46" cy="35" r="8" />
        <rect x="17" y="33" width="33" height="13" rx="6.5" />
      </g>
      <line x1="24" y1="48" x2="20" y2="57" stroke="#4FC3F7" stroke-width="3.4" stroke-linecap="round" />
      <g stroke="#4FC3F7" stroke-width="2.4" stroke-linecap="round">
        <line x1="38" y1="48" x2="38" y2="56" />
        <line x1="34" y1="52" x2="42" y2="52" />
        <line x1="35" y1="49.2" x2="41" y2="54.8" />
        <line x1="41" y1="49.2" x2="35" y2="54.8" />
      </g>
    </g>

    <!-- 雾：浅云 + 横线 -->
    <g v-else-if="kind === 'fog'">
      <g fill="#CFD8DC">
        <circle cx="23" cy="33" r="10" />
        <circle cx="35" cy="28" r="13" />
        <circle cx="46" cy="34" r="8" />
        <rect x="17" y="32" width="33" height="13" rx="6.5" />
      </g>
      <g stroke="#B0BEC5" stroke-width="3" stroke-linecap="round">
        <line x1="18" y1="50" x2="46" y2="50" />
        <line x1="23" y1="56" x2="41" y2="56" />
      </g>
    </g>

    <!-- 霾：淡日 + 横带 -->
    <g v-else-if="kind === 'haze'">
      <circle cx="32" cy="20" r="8" fill="#FFE0B2" />
      <g stroke="#BCAAA4" stroke-width="4" stroke-linecap="round">
        <line x1="12" y1="36" x2="52" y2="36" />
        <line x1="12" y1="46" x2="52" y2="46" />
        <line x1="12" y1="56" x2="52" y2="56" />
      </g>
    </g>

    <!-- 沙尘：沙色云 + 波浪 + 尘点 -->
    <g v-else-if="kind === 'dust'">
      <g fill="#C8A87C">
        <circle cx="23" cy="33" r="10" />
        <circle cx="35" cy="28" r="13" />
        <circle cx="46" cy="34" r="8" />
        <rect x="17" y="32" width="33" height="13" rx="6.5" />
      </g>
      <g stroke="#B08D57" stroke-width="3" stroke-linecap="round" fill="none">
        <path d="M16 49 q5 -4 10 0 q5 4 10 0" />
        <path d="M20 56 q5 -4 10 0 q5 4 10 0" />
      </g>
      <circle cx="47" cy="54" r="1.6" fill="#B08D57" />
      <circle cx="44" cy="59" r="1.3" fill="#B08D57" />
    </g>

    <!-- 风：风痕曲线 -->
    <g v-else-if="kind === 'wind'">
      <g stroke="#90A4AE" stroke-width="3.2" stroke-linecap="round" fill="none">
        <path d="M14 26 q10 -6 22 0 q10 5 16 0" />
        <path d="M18 37 q10 -6 22 0 q10 5 16 0" />
        <path d="M14 48 q10 -6 22 0 q10 5 16 0" />
      </g>
    </g>

    <!-- 兜底：通用云 -->
    <g v-else>
      <g fill="#B0BEC5">
        <circle cx="23" cy="35" r="10" />
        <circle cx="35" cy="30" r="13" />
        <circle cx="46" cy="36" r="8" />
        <rect x="17" y="34" width="33" height="13" rx="6.5" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.weather-icon {
  display: block;
  flex-shrink: 0;
}
</style>
