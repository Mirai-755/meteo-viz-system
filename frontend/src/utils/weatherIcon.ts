/**
 * 天气现象文字 -> Element Plus 图标名 映射
 */
export function getWeatherIcon(text: string): string {
  if (!text) return 'PartlyCloudy'
  if (text.includes('雷')) return 'Lightning'
  if (text.includes('雪')) return 'MostlyCloudy'
  if (text.includes('雨')) return /大|暴|强/.test(text) ? 'Pouring' : 'Drizzling'
  if (text.includes('晴')) return 'Sunny'
  if (text.includes('云')) return 'MostlyCloudy'
  if (text.includes('阴')) return 'Cloudy'
  if (text.includes('雾') || text.includes('霾')) return 'Cloudy'
  return 'PartlyCloudy'
}
