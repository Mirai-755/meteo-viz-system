/**
 * 县级行政区实况派生（纯计算，无网络 / 无 DOM）：
 *
 * 地级市（config/cities.ts）有真实观测值；县级行政区（config/counties.ts）没有独立观测。
 * 为让全部县级行政区（县 / 县级市 / 市辖区）参与地图可视化（点位着色 + 插值），
 * 从地级市观测场做空间插值派生其值：
 * - 标量要素（温度/体感/湿度/气压/风速/降水/能见度）：高斯核加权插值（复用 interpolate.gaussSample，
 *   与插值栅格同一套权重参数，保证点位颜色与色块严格一致）；
 * - 离散量（风向/天气现象/风力等级/数据时间）：取最近地级市（最近邻）。
 *
 * 零新增上游 API 调用（后端 getOverview 仍只查地级市），mock 与真实数据源行为一致。
 */
import type { WeatherNow, WeatherNowMap } from '@/types/weather'
import { CITIES } from '@/config/cities'
import { COUNTIES } from '@/config/counties'
import { gaussSample, type Station } from './interpolate'

/** 可做空间插值的标量要素字段 */
type ScalarField =
  | 'tempC'
  | 'feelsLikeC'
  | 'humidityPct'
  | 'pressureHpa'
  | 'windSpeedKmh'
  | 'precipMm'
  | 'visKm'

const SCALAR_FIELDS: ScalarField[] = [
  'tempC',
  'feelsLikeC',
  'humidityPct',
  'pressureHpa',
  'windSpeedKmh',
  'precipMm',
  'visKm',
]

/**
 * 由地级市观测场派生全部县级行政区实况。
 * @param citiesNow 地级市观测场（id -> WeatherNow），缺失观测的城市自动跳过
 * @returns 县级行政区 id -> 派生 WeatherNow（有观测的地级市 id 不在此结果中）
 */
export function deriveCountyNowMap(citiesNow: WeatherNowMap): WeatherNowMap {
  // 有观测的地级市（作为插值信息源）
  const observed = CITIES.filter((c) => citiesNow[c.id])
  if (!observed.length) return {}

  // 每个标量要素构建一个站点场（避免逐县级行政区重复构造）
  const stationsByField = {} as Record<ScalarField, Station[]>
  for (const f of SCALAR_FIELDS) {
    stationsByField[f] = observed.map((c) => ({
      lon: c.lon,
      lat: c.lat,
      value: citiesNow[c.id][f],
    }))
  }

  // 最近邻用：观测地级市的坐标 + 完整实况
  const obsLocs = observed.map((c) => ({ lon: c.lon, lat: c.lat, now: citiesNow[c.id] }))

  const result: WeatherNowMap = {}
  for (const c of COUNTIES) {
    // 防御：县级行政区 id 若已有真实观测则跳过（避免覆盖）
    if (citiesNow[c.id]) continue

    // 最近邻地级市（用于离散量与回退值）
    let best = obsLocs[0]
    let bestD = Infinity
    for (const o of obsLocs) {
      const dlon = o.lon - c.lon
      const dlat = o.lat - c.lat
      const d2 = dlon * dlon + dlat * dlat
      if (d2 < bestD) {
        bestD = d2
        best = o
      }
    }

    const sample = (f: ScalarField): number => {
      const v = gaussSample(stationsByField[f], c.lon, c.lat)
      return v ?? best.now[f]
    }

    const now: WeatherNow = {
      tempC: sample('tempC'),
      feelsLikeC: sample('feelsLikeC'),
      humidityPct: sample('humidityPct'),
      pressureHpa: sample('pressureHpa'),
      windSpeedKmh: sample('windSpeedKmh'),
      precipMm: sample('precipMm'),
      visKm: sample('visKm'),
      // 离散量取最近邻
      text: best.now.text,
      windDir: best.now.windDir,
      windScale: best.now.windScale,
      updateTime: best.now.updateTime,
    }
    result[c.id] = now
  }
  return result
}
