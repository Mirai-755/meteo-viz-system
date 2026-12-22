/**
 * 气象要素可视化系统 —— 前端数据模型
 * 字段命名与后端归一化后的内部接口保持一致（见开发文档 §10.1 / §10.2），
 * 前端不再感知和风天气上游的原始字段结构。
 */

/** 统一接口响应结构 { code, message, data } */
export interface ApiResponse<T> {
  /** 0 表示成功，非 0 表示失败 */
  code: number
  message: string
  data: T
}

/** 城市信息（城市搜索候选结果） */
export interface CityInfo {
  /** LocationID，如 101210101 */
  id: string
  /** 城市名 */
  name: string
  /** 一级行政区（省/直辖市） */
  adm1: string
  /** 二级行政区（市/区） */
  adm2: string
  /** 纬度 */
  lat: number
  /** 经度 */
  lon: number
}

/** 实况天气 */
export interface WeatherNow {
  /** 温度（℃） */
  tempC: number
  /** 体感温度（℃） */
  feelsLikeC: number
  /** 天气现象文字 */
  text: string
  /** 相对湿度（%） */
  humidityPct: number
  /** 气压（hPa） */
  pressureHpa: number
  /** 风向文字 */
  windDir: string
  /** 风力等级 */
  windScale: string
  /** 风速（km/h） */
  windSpeedKmh: number
  /** 当前降水量（mm） */
  precipMm: number
  /** 能见度（km） */
  visKm: number
  /** 数据发布时间（ISO 8601） */
  updateTime: string
}

/** 逐小时预报条目 */
export interface HourlyItem {
  /** 预报时刻（ISO 8601） */
  fxTime: string
  /** 温度（℃） */
  tempC: number
  /** 天气现象 */
  text: string
  /** 相对湿度（%） */
  humidityPct: number
  /** 气压（hPa） */
  pressureHpa: number
  /** 风向文字 */
  windDir: string
  /** 风速（km/h） */
  windSpeedKmh: number
  /** 降水量（mm） */
  precipMm: number
}

/** 逐日预报条目 */
export interface DailyItem {
  /** 预报日期（YYYY-MM-DD） */
  fxDate: string
  /** 最高温度（℃） */
  tempMaxC: number
  /** 最低温度（℃） */
  tempMinC: number
  /** 白天天气现象 */
  textDay: string
  /** 夜间天气现象 */
  textNight: string
  /** 日出时间（当地时间 HH:mm） */
  sunrise: string
  /** 日落时间（当地时间 HH:mm） */
  sunset: string
  /** 白天风向 */
  windDirDay: string
  /** 白天风力等级 */
  windScaleDay: string
  /** 日降水量（mm） */
  precipMm: number
}

/** 实况数据（含城市信息） */
export interface NowData {
  cityId: string
  cityName: string
  now: WeatherNow
}

/** 全国城市实况总览（cityId -> 实况），供地图要素着色与悬浮标签使用 */
export type WeatherNowMap = Record<string, WeatherNow>

/** 逐小时序列 */
export interface HourlyData {
  location: string
  items: HourlyItem[]
}

/** 逐日序列 */
export interface DailyData {
  location: string
  items: DailyItem[]
}

/** 图表所用的趋势序列（由 HourlyItem 派生） */
export interface TrendSeries {
  times: string[]
  temp: number[]
  humidity: number[]
  pressure: number[]
  wind: number[]
  windDir: string[]
  precip: number[]
  text: string[]
}

/** 收藏城市（本地 localStorage 持久化） */
export interface FavoriteCity {
  id: string
  name: string
  adm1: string
  adm2: string
}
