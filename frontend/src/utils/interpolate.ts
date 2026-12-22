/**
 * 气象要素空间插值（IDW 反距离权重）与栅格渲染
 * 对全国站点观测值做平滑插值，生成半透明栅格覆盖在地图上，使颜色过渡丝滑。
 *
 * 数据缺失区域（站点稀疏/远离站点）的处理：
 * 1. 逐步扩大搜索半径（2° 分桶，最多扩到 24°），确保稀疏区也能用最近的站点插值，不留空洞；
 * 2. 距离羽化：最近站点越远，透明度越低，从「有数据区」到「无数据区」平滑淡出，
 *    而不是生硬的透明硬边。这样陆地稀疏区（藏北、沙漠腹地等）也能被平滑填充。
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
const ALPHA = 0.6 // 覆盖层基础透明度

/** 分桶粒度（度），用于快速查找邻近站点 */
const BUCKET_SIZE = 2
/** 最大搜索半径（桶数）：2° × 12 = 24°，可覆盖全国任意稀疏区 */
const MAX_SEARCH_BUCKETS = 12
/** 距离羽化：最近站点距离 ≤ FADE_START（度）时完全不透明；≥ FADE_END（度）时完全透明 */
const FADE_START = 3.0
const FADE_END = 7.0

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
  const buckets = new Map<string, Station[]>()
  for (const s of stations) {
    const key = `${Math.floor(s.lon / BUCKET_SIZE)},${Math.floor(s.lat / BUCKET_SIZE)}`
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
    const by = Math.floor(lat / BUCKET_SIZE)
    for (let x = 0; x < RASTER_W; x++) {
      const lon = west + (x + 0.5) * lonStep
      const bx = Math.floor(lon / BUCKET_SIZE)

      // 逐步扩大搜索半径（ring 收集），直到凑够足够站点或达到最大半径。
      // 这样站点稀疏区也能找到远处站点参与插值，避免透明空洞。
      const nearby: { s: Station; d2: number }[] = []
      for (let r = 1; r <= MAX_SEARCH_BUCKETS; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue // 只取当前环
            const arr = buckets.get(`${bx + dx},${by + dy}`)
            if (!arr) continue
            for (const s of arr) {
              const dlon = s.lon - lon
              const dlat = s.lat - lat
              nearby.push({ s, d2: dlon * dlon + dlat * dlat })
            }
          }
        }
        if (nearby.length >= IDW_K * 2) break
      }

      const idx = (y * RASTER_W + x) * 4
      if (!nearby.length) {
        img.data[idx + 3] = 0 // 完全无站点（理论上不会发生）保持透明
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
      const [rCol, gCol, bCol] = rampColor(colors, t)

      // 距离羽化：最近站点越远透明度越低，平滑过渡填充缺失区
      const nearestDeg = Math.sqrt(top[0].d2)
      let alphaMul = 1
      if (nearestDeg > FADE_START) {
        alphaMul = Math.max(0, 1 - (nearestDeg - FADE_START) / (FADE_END - FADE_START))
      }

      img.data[idx] = rCol
      img.data[idx + 1] = gCol
      img.data[idx + 2] = bCol
      img.data[idx + 3] = Math.round(255 * ALPHA * alphaMul)
    }
  }

  ctx.putImageData(img, 0, 0)
  return { canvas, min, max }
}
