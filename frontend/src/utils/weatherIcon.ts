/**
 * 天气现象文字 -> 天气类型 分类。
 * 供 components/WeatherIcon.vue 渲染对应的自定义 SVG 图标。
 *
 * 规则：按「更严重现象优先」依次匹配，天然兼容「多云转晴 / 阴转多云 / 小雨转中雨」
 * 等转折文案（会取其中更“恶劣”的一方作为代表图标，符合常见天气 App 的呈现习惯）。
 */

export type WeatherKind =
  | 'sunny' // 晴
  | 'partly' // 多云 / 晴间多云 / 局部多云
  | 'overcast' // 阴
  | 'rain' // 小雨 / 中雨 / 阵雨
  | 'heavyRain' // 大雨 / 暴雨 / 大暴雨
  | 'thunder' // 雷阵雨 / 雷 / 冰雹
  | 'snow' // 小雪 / 中雪
  | 'heavySnow' // 大雪 / 暴雪
  | 'sleet' // 雨夹雪 / 冻雨 / 雨雪
  | 'fog' // 雾
  | 'haze' // 霾
  | 'dust' // 扬沙 / 浮尘 / 沙尘暴
  | 'wind' // 大风 / 狂风 / 台风 / 龙卷风
  | 'unknown' // 兜底

export function classifyWeather(text: string): WeatherKind {
  if (!text) return 'unknown'

  // 雷暴 / 冰雹（优先级最高，覆盖「雷阵雨」「雷阵雨伴有冰雹」）
  if (/雷|闪电|冰雹/.test(text)) return 'thunder'
  // 强风系统：台风 / 龙卷风 / 热带风暴
  if (/龙卷|台风|飓风|热带风暴|气旋/.test(text)) return 'wind'
  // 沙尘：扬沙 / 浮尘 / 沙尘暴
  if (/沙尘|扬沙|浮尘|尘暴|沙暴|沙/.test(text)) return 'dust'
  // 雾
  if (/雾/.test(text)) return 'fog'
  // 霾
  if (/霾/.test(text)) return 'haze'
  // 雨夹雪 / 冻雨 / 雨雪
  if (/雨夹雪|冻雨|雨雪/.test(text)) return 'sleet'
  // 雪：暴雪/大雪 -> 大雪；其余 -> 雪
  if (/暴雪|大雪/.test(text)) return 'heavySnow'
  if (/雪/.test(text)) return 'snow'
  // 雨：大暴雨/暴雨/大雨/强降雨 -> 暴雨；其余 -> 雨
  if (/大暴雨|暴雨|大雨|强降雨|强降水/.test(text)) return 'heavyRain'
  if (/雨/.test(text)) return 'rain'
  // 风
  if (/大风|狂风|风/.test(text)) return 'wind'
  // 阴
  if (/阴/.test(text)) return 'overcast'
  // 多云 / 晴间多云 / 局部多云 / 少云
  if (/多云|晴间多云|局部多云|少云|云/.test(text)) return 'partly'
  // 晴
  if (/晴/.test(text)) return 'sunny'

  return 'unknown'
}

/**
 * 兼容旧调用方：仍返回一个稳定的标识，供需要字符串 key 的场景使用。
 * 新代码请直接用 classifyWeather + WeatherIcon 组件。
 */
export function getWeatherIcon(text: string): WeatherKind {
  return classifyWeather(text)
}
