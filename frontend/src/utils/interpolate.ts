/**
 * 气象要素空间插值（高斯核加权）与栅格渲染
 * 对全国站点观测值做平滑插值，生成半透明栅格覆盖在地图上，使颜色过渡丝滑。
 *
 * 抗色块/断层处理（阶段一）：
 * 1. 高斯核加权（w = exp(-d²/2σ²)）替代 IDW 的 top-K 硬截断——权重随距离连续衰减，
 *    消除「相邻像素最近 K 站集合突变」导致的棱线/圈层（断层主因）；
 * 2. 先平滑值域再上色：对插值结果做 2 遍 3×3 高斯模糊（模糊「值」而非「颜色」），进一步消除断层；
 * 3. 上色时叠加 Bayer 4×4 有序抖动（±1），消除 8-bit 色带的 banding；
 * 4. 分辨率自适应容器尺寸 × devicePixelRatio（封顶 1600×1200），放大后更清晰；
 * 5. 数据缺失区域（站点稀疏）保留「距离羽化」：最近站点越远透明度越低，平滑淡出填充。
 */

export interface Station {
  lon: number
  lat: number
  value: number
}

export interface RasterOptions {
  /** 目标栅格宽度（像素，内部会 clamp 到 [64, MAX_W]） */
  width?: number
  /** 目标栅格高度（像素，内部会 clamp 到 [64, MAX_H]） */
  height?: number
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

/** 栅格分辨率默认值与上限（自适应时封顶，防止超大容器导致插值过慢） */
const DEFAULT_W = 640
const DEFAULT_H = 460
export const MAX_W = 1600
export const MAX_H = 1200

/** 高斯核权重参数：w = exp(-d² / 2σ²)，σ 单位「度」（约 2~3 个地级市间距） */
const GAUSS_SIGMA = 2.5
const INV_2SIGMA2 = 1 / (2 * GAUSS_SIGMA * GAUSS_SIGMA)
/** 高斯核有效半径（3σ ≈ 7.5°），超出权重 < exp(-4.5)≈1%，可安全截断 */
const GAUSS_CUTOFF = 3 * GAUSS_SIGMA

/** 分桶粒度（度），用于快速查找邻近站点 */
const BUCKET_SIZE = 2
/** 高斯核有效半径覆盖的桶数（向上取整） */
const CUTOFF_BUCKETS = Math.max(2, Math.ceil(GAUSS_CUTOFF / BUCKET_SIZE))
/** 稀疏区兜底最大搜索半径（桶数）：2° × 12 = 24°，覆盖全国任意稀疏区 */
const MAX_SEARCH_BUCKETS = 12

/** 距离羽化：最近站点距离 ≤ FADE_START（度）时完全不透明；≥ FADE_END（度）时完全透明 */
const FADE_START = 3.0
const FADE_END = 7.0

/** 覆盖层基础透明度 */
const ALPHA = 0.6

/** 值域高斯模糊遍数（3×3 分离核，模糊「值」而非「颜色」） */
const BLUR_PASSES = 2
/** 距离羽化 alpha 的模糊遍数（alpha 是 Voronoi 分片场，需更强模糊消除稀疏区脊线） */
const ALPHA_BLUR_PASSES = 4

/** Bayer 4×4 有序抖动矩阵（阈值 0..15，行优先） */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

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

const clampByte = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v)
const clampInt = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, Math.round(v)))

/** 3×3 高斯模糊（分离核 [0.25, 0.5, 0.25]，边界 clamp），就地写回 values */
function blurValues(values: Float32Array, w: number, h: number, passes: number) {
  const tmp = new Float32Array(w * h)
  for (let p = 0; p < passes; p++) {
    // 水平
    for (let y = 0; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) {
        const x0 = x > 0 ? x - 1 : 0
        const x1 = x < w - 1 ? x + 1 : w - 1
        tmp[row + x] = 0.25 * values[row + x0] + 0.5 * values[row + x] + 0.25 * values[row + x1]
      }
    }
    // 垂直
    for (let y = 0; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) {
        const y0 = y > 0 ? y - 1 : 0
        const y1 = y < h - 1 ? y + 1 : h - 1
        values[row + x] = 0.25 * tmp[y0 * w + x] + 0.5 * tmp[row + x] + 0.25 * tmp[y1 * w + x]
      }
    }
  }
}

/**
 * 站点观测值 → 插值「值场」（不含颜色映射）。
 * 高斯核加权 + 值域模糊，返回逐像素 value、距离羽化 alpha 与数值区间。
 * 供 CPU 上色（renderInterpRaster）使用。
 */
export interface FieldResult {
  values: Float32Array
  alphas: Float32Array
  min: number
  max: number
}

export function interpolateField(stations: Station[], w: number, h: number): FieldResult | null {
  if (!stations.length) return null
  const cw = clampInt(w, 64, MAX_W)
  const ch = clampInt(h, 64, MAX_H)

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

  const { north, south, east, west } = RASTER_BOUNDS
  const lonStep = (east - west) / cw
  const latStep = (north - south) / ch

  // 第一遍：逐像素计算插值 value 与距离羽化 alpha
  const values = new Float32Array(cw * ch)
  const alphas = new Float32Array(cw * ch)

  for (let y = 0; y < ch; y++) {
    const lat = north - (y + 0.5) * latStep
    const by = Math.floor(lat / BUCKET_SIZE)
    for (let x = 0; x < cw; x++) {
      const lon = west + (x + 0.5) * lonStep
      const bx = Math.floor(lon / BUCKET_SIZE)
      const idx = y * cw + x

      // 收集高斯核有效半径内的站点（圆形搜索，含中心桶；ring 从 1 起会遗漏中心桶，
      // 使站点在 2° 桶边界处「出现/消失」，产生横竖条带伪影）
      const gauss: { s: Station; d2: number }[] = []
      for (let dy = -CUTOFF_BUCKETS; dy <= CUTOFF_BUCKETS; dy++) {
        for (let dx = -CUTOFF_BUCKETS; dx <= CUTOFF_BUCKETS; dx++) {
          if (dx * dx + dy * dy > CUTOFF_BUCKETS * CUTOFF_BUCKETS) continue // 欧氏半径过滤
          const arr = buckets.get(`${bx + dx},${by + dy}`)
          if (!arr) continue
          for (const s of arr) {
            const dlon = s.lon - lon
            const dlat = s.lat - lat
            gauss.push({ s, d2: dlon * dlon + dlat * dlat })
          }
        }
      }

      if (gauss.length) {
        // 高斯核加权平均：权重随距离连续衰减，无棱线
        let sum = 0
        let wsum = 0
        let nearestD2 = Infinity
        for (const { s, d2 } of gauss) {
          const wt = Math.exp(-d2 * INV_2SIGMA2)
          sum += s.value * wt
          wsum += wt
          if (d2 < nearestD2) nearestD2 = d2
        }
        values[idx] = sum / wsum
        const nearestDeg = Math.sqrt(nearestD2)
        alphas[idx] =
          nearestDeg > FADE_START
            ? Math.max(0, 1 - (nearestDeg - FADE_START) / (FADE_END - FADE_START))
            : 1
      } else {
        // 稀疏区：扩大搜索，对所有远处站点做高斯核加权（值连续，不取「最近站点值」，
        // 避免 Voronoi 边界处的离散色块）；最近站点越远 alpha 越淡，平滑淡出填充。
        let sum = 0
        let wsum = 0
        let nearestD2 = Infinity
        for (let dy = -MAX_SEARCH_BUCKETS; dy <= MAX_SEARCH_BUCKETS; dy++) {
          for (let dx = -MAX_SEARCH_BUCKETS; dx <= MAX_SEARCH_BUCKETS; dx++) {
            const rr = dx * dx + dy * dy
            if (rr <= CUTOFF_BUCKETS * CUTOFF_BUCKETS || rr > MAX_SEARCH_BUCKETS * MAX_SEARCH_BUCKETS) continue
            const arr = buckets.get(`${bx + dx},${by + dy}`)
            if (!arr) continue
            for (const s of arr) {
              const dlon = s.lon - lon
              const dlat = s.lat - lat
              const d2 = dlon * dlon + dlat * dlat
              const wt = Math.exp(-d2 * INV_2SIGMA2)
              sum += s.value * wt
              wsum += wt
              if (d2 < nearestD2) nearestD2 = d2
            }
          }
        }
        if (wsum > 0) {
          values[idx] = sum / wsum
          const nearestDeg = Math.sqrt(nearestD2)
          alphas[idx] = Math.max(0, 1 - (nearestDeg - FADE_START) / (FADE_END - FADE_START))
        } else {
          values[idx] = 0
          alphas[idx] = 0
        }
      }
    }
  }

  // 平滑值域（先模糊「值」，再上色，避免糊掉色带边界）
  blurValues(values, cw, ch, BLUR_PASSES)
  // 距离羽化 alpha 基于「最近站点距离」，是 Voronoi 分片场，cell 边界有脊线；
  // 用更强模糊消除稀疏区 alpha 的方块/棱线。
  blurValues(alphas, cw, ch, ALPHA_BLUR_PASSES)
  return { values, alphas, min, max }
}

/**
 * 生成插值栅格 canvas（CPU 上色路径）。
 * @param stations 站点（lon/lat/value）
 * @param colors   色带（低值 -> 高值）
 * @param opts     可选分辨率（默认 640×460，内部封顶 1600×1200）
 */
export function renderInterpRaster(
  stations: Station[],
  colors: string[],
  opts?: RasterOptions,
): RasterResult | null {
  if (!stations.length || !colors.length) return null
  const w = clampInt(opts?.width ?? DEFAULT_W, 64, MAX_W)
  const h = clampInt(opts?.height ?? DEFAULT_H, 64, MAX_H)
  const field = interpolateField(stations, w, h)
  if (!field) return null
  const { values, alphas, min, max } = field

  // 第二遍：值域 -> 颜色（含 Bayer 抖动）+ 透明度写入 ImageData
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(w, h)

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      const pi = idx * 4
      const a = alphas[idx]
      if (a <= 0) {
        img.data[pi + 3] = 0 // 完全无站点保持透明
        continue
      }
      const t = Math.max(0, Math.min(1, (values[idx] - min) / (max - min)))
      const [rCol, gCol, bCol] = rampColor(colors, t)
      // Bayer 4×4 有序抖动 ±1，消除 8-bit 色带 banding
      const dith = BAYER4[(y & 3) * 4 + (x & 3)] < 8 ? -1 : 1
      img.data[pi] = clampByte(rCol + dith)
      img.data[pi + 1] = clampByte(gCol + dith)
      img.data[pi + 2] = clampByte(bCol + dith)
      img.data[pi + 3] = Math.round(255 * ALPHA * a)
    }
  }

  ctx.putImageData(img, 0, 0)
  return { canvas, min, max }
}
