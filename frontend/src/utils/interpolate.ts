/**
 * 气象要素空间插值（IDW 反距离权重）与栅格渲染
 * 对全国站点观测值做平滑插值，生成半透明栅格覆盖在地图上，使颜色过渡丝滑。
 */

export interface Station {
  lon: number
  lat: number
  value: number
}

export interface RasterResult {
  canvas: HTMLCanvasElement
  min: number
  max: number
}

/** 插值栅格覆盖范围（经纬度，覆盖中国大陆 + 海南 + 南海诸岛） */
export const RASTER_BOUNDS = {
  north: 54.5,
  south: 16.0,
  east: 136.0,
  west: 72.0,
}

/** 栅格分辨率 */
const RASTER_W = 420
const RASTER_H = 300

/** IDW 参数 */
const IDW_K = 12 // 参与插值的最近站点数
const IDW_POWER = 2 // 距离权重指数
const ALPHA = 0.6 // 覆盖层透明度

/** 十六进制颜色 -> [r,g,b] */
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(v, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** 在色带上按 t∈[0,1] 线性取色 */
function rampColor(colors: string[], t: number): [number, number, number] {
  const seg = t * (colors.length - 1)
  const i = Math.min(Math.floor(seg), colors.length - 2)
  const f = seg - i
  const c0 = hexToRgb(colors[i])
  const c1 = hexToRgb(colors[i + 1])
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * f),
    Math.round(c0[1] + (c1[1] - c0[1]) * f),
    Math.round(c0[2] + (c1[2] - c0[2]) * f),
  ]
}

/**
 * 生成插值栅格 canvas。
 * @param stations 站点（lon/lat/value）
 * @param colors   色带（低值 -> 高值）
 */
export function renderInterpRaster(
  stations: Station[],
  colors: string[],
): RasterResult | null {
  if (!stations.length || !colors.length) return null

  // 动态数值区间（含 padding，保证色带充分展开）
  let min = Infinity
  let max = -Infinity
  for (const s of stations) {
    if (s.value < min) min = s.value
    if (s.value > max) max = s.value
  }
  if (min === max) {
    min -= 1
    max += 1
  }
  const pad = (max - min) * 0.08
  min -= pad
  max += pad

  // 站点按 2° 网格分桶，供快速查找邻近站点
  const bucketSize = 2
  const buckets = new Map<string, Station[]>()
  for (const s of stations) {
    const key = `${Math.floor(s.lon / bucketSize)},${Math.floor(s.lat / bucketSize)}`
    const arr = buckets.get(key)
    if (arr) arr.push(s)
    else buckets.set(key, [s])
  }

  const canvas = document.createElement('canvas')
  canvas.width = RASTER_W
  canvas.height = RASTER_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(RASTER_W, RASTER_H)

  const { north, south, east, west } = RASTER_BOUNDS
  const lonStep = (east - west) / RASTER_W
  const latStep = (north - south) / RASTER_H

  for (let y = 0; y < RASTER_H; y++) {
    const lat = north - (y + 0.5) * latStep
    const by = Math.floor(lat / bucketSize)
    for (let x = 0; x < RASTER_W; x++) {
      const lon = west + (x + 0.5) * lonStep
      const bx = Math.floor(lon / bucketSize)

      // 收集附近 5×5 桶内的站点（约 10° 范围）
      const nearby: { s: Station; d2: number }[] = []
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const arr = buckets.get(`${bx + dx},${by + dy}`)
          if (!arr) continue
          for (const s of arr) {
            const dlon = s.lon - lon
            const dlat = s.lat - lat
            nearby.push({ s, d2: dlon * dlon + dlat * dlat })
          }
        }
      }

      const idx = (y * RASTER_W + x) * 4
      if (!nearby.length) {
        img.data[idx + 3] = 0 // 无站点海域保持透明
        continue
      }

      nearby.sort((a, b) => a.d2 - b.d2)
      const top = nearby.slice(0, IDW_K)
      let sum = 0
      let wsum = 0
      for (const { s, d2 } of top) {
        const w = 1 / Math.pow(Math.sqrt(d2) + 1e-4, IDW_POWER)
        sum += s.value * w
        wsum += w
      }
      const v = wsum ? sum / wsum : stations[0].value
      const t = Math.max(0, Math.min(1, (v - min) / (max - min)))
      const [r, g, b] = rampColor(colors, t)
      img.data[idx] = r
      img.data[idx + 1] = g
      img.data[idx + 2] = b
      img.data[idx + 3] = Math.round(255 * ALPHA)
    }
  }

  ctx.putImageData(img, 0, 0)
  return { canvas, min, max }
}
