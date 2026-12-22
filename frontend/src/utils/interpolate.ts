/**
 * 气象要素空间插值（高斯核加权）、色带查表（LUT）与栅格上色。
 *
 * 本模块为「纯计算」：不依赖 document / window，可同时被主线程与 Web Worker 引用。
 * 上色统一走 colorizeField（传入 2D 上下文），主线程用 CanvasRenderingContext2D，
 * worker 用 OffscreenCanvasRenderingContext2D，二者接口一致。
 *
 * 抗色块/断层处理：
 * 1. 高斯核加权（w = exp(-d²/2σ²)）替代 IDW 的 top-K 硬截断——权重随距离连续衰减，
 *    消除「相邻像素最近 K 站集合突变」导致的棱线/圈层（断层主因）；
 * 2. 先平滑值域再上色：对插值结果做 2 遍 3×3 高斯模糊（模糊「值」而非「颜色」），进一步消除断层；
 * 3. 上色时叠加 Bayer 4×4 有序抖动（±1），消除 8-bit 色带的 banding；
 * 4. 数据缺失区域（站点稀疏）保留「距离羽化」：最近站点越远透明度越低，平滑淡出填充。
 *
 * 性能（P1 优化）：
 * - 站点分桶 key 由字符串改为数值 by*BUCKET_KEY_BASE+bx，去除逐像素字符串分配；
 * - 上色改为 256 级 Uint8Array LUT 查表（buildColorLut），去除逐像素 parseInt。
 */

export interface Station {
  lon: number
  lat: number
  value: number
}

/** 插值「值场」：逐像素 value、距离羽化 alpha 与数值区间（不含颜色映射） */
export interface FieldResult {
  values: Float32Array
  alphas: Float32Array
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

/** 栅格分辨率上限（封顶，防止超大容器导致插值过慢） */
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

/** 值域高斯模糊遍数（3×3 分离核，模糊「值」而非「颜色」） */
const BLUR_PASSES = 2
/** 距离羽化 alpha 的模糊遍数（alpha 是 Voronoi 分片场，需更强模糊消除稀疏区脊线） */
const ALPHA_BLUR_PASSES = 4

/** 数值分桶 key 基数：key = by*BUCKET_KEY_BASE + bx（by/bx 均为小整数，基数足够大避免冲突） */
const BUCKET_KEY_BASE = 4096

/** 覆盖层基础透明度 */
const ALPHA = 0.9

/** Bayer 4×4 有序抖动矩阵（阈值 0..15，行优先） */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

/** 十六进制颜色 -> [r,g,b] */
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(v, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const clampInt = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, Math.round(v)))
const clampByte = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v)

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

/** 栅格尺寸 clamp 到 [64, MAX]（主线程与 worker 统一入口，保证插值与画布尺寸一致） */
export function clampRasterSize(w: number, h: number): { w: number; h: number } {
  return { w: clampInt(w, 64, MAX_W), h: clampInt(h, 64, MAX_H) }
}

/**
 * 站点观测值 → 插值「值场」（不含颜色映射）。
 * 高斯核加权 + 值域模糊，返回逐像素 value、距离羽化 alpha 与数值区间。
 */
export function interpolateField(stations: Station[], w: number, h: number): FieldResult | null {
  if (!stations.length) return null
  const { w: cw, h: ch } = clampRasterSize(w, h)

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

  // 站点按 2° 网格分桶，key 用数值 by*BUCKET_KEY_BASE+bx（避免逐像素字符串分配）
  const buckets = new Map<number, Station[]>()
  for (const s of stations) {
    const key = Math.floor(s.lat / BUCKET_SIZE) * BUCKET_KEY_BASE + Math.floor(s.lon / BUCKET_SIZE)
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
          const arr = buckets.get((by + dy) * BUCKET_KEY_BASE + (bx + dx))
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
            const arr = buckets.get((by + dy) * BUCKET_KEY_BASE + (bx + dx))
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
 * 高斯核加权单点采样：在 (lon, lat) 处从站点场采样单个值。
 * 与 interpolateField 使用同一套权重参数（σ、截断半径），保证点位采样值与栅格颜色严格一致。
 * 用于县级市等「虚拟站点」的派生值（其值 = 地级市观测场在该坐标的插值结果）。
 * @returns 采样值；无有效邻站时返回 null
 */
export function gaussSample(stations: Station[], lon: number, lat: number): number | null {
  const cutoff2 = GAUSS_CUTOFF * GAUSS_CUTOFF
  let sum = 0
  let wsum = 0
  for (const s of stations) {
    const dlon = s.lon - lon
    const dlat = s.lat - lat
    const d2 = dlon * dlon + dlat * dlat
    if (d2 > cutoff2) continue
    const wt = Math.exp(-d2 * INV_2SIGMA2)
    sum += s.value * wt
    wsum += wt
  }
  return wsum > 0 ? sum / wsum : null
}

/**
 * 预生成 256 级色带 LUT（Uint8Array，RGB 交错，共 256*3 字节）。
 * 上色时按 t∈[0,1] 直接查表，替代逐像素的 hex 解析与线性插值。
 */
export function buildColorLut(colors: string[]): Uint8Array {
  const lut = new Uint8Array(256 * 3)
  const stops = colors.map(hexToRgb)
  const n = stops.length
  for (let i = 0; i < 256; i++) {
    const seg = (i / 255) * (n - 1)
    const k = Math.min(Math.floor(seg), n - 2)
    const f = seg - k
    const c0 = stops[k]
    const c1 = stops[k + 1]
    lut[i * 3] = Math.round(c0[0] + (c1[0] - c0[0]) * f)
    lut[i * 3 + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * f)
    lut[i * 3 + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * f)
  }
  return lut
}

/** 与主线程 CanvasRenderingContext2D / worker OffscreenCanvasRenderingContext2D 兼容的最小 2D 接口 */
interface Raster2DContext {
  createImageData(w: number, h: number): ImageData
  putImageData(img: ImageData, x: number, y: number): void
}

/**
 * 值场 → 颜色写入上下文（第二遍：LUT 查表 + Bayer 抖动 + 距离羽化 alpha）。
 * @param ctx   2D 上下文（主线程 canvas 或 worker OffscreenCanvas）
 * @param field interpolateField 的返回结果
 * @param lut   buildColorLut 的返回结果
 */
export function colorizeField(
  ctx: Raster2DContext,
  field: FieldResult,
  lut: Uint8Array,
  w: number,
  h: number,
): void {
  const { values, alphas, min, max } = field
  const img = ctx.createImageData(w, h)
  const data = img.data

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      const pi = idx * 4
      const a = alphas[idx]
      if (a <= 0) {
        data[pi + 3] = 0 // 完全无站点保持透明
        continue
      }
      const t = (values[idx] - min) / (max - min)
      const li = (t <= 0 ? 0 : t >= 1 ? 255 : (t * 255) | 0) * 3
      // Bayer 4×4 有序抖动 ±1，消除 8-bit 色带 banding
      const dith = BAYER4[(y & 3) * 4 + (x & 3)] < 8 ? -1 : 1
      data[pi] = clampByte(lut[li] + dith)
      data[pi + 1] = clampByte(lut[li + 1] + dith)
      data[pi + 2] = clampByte(lut[li + 2] + dith)
      data[pi + 3] = Math.round(255 * ALPHA * a)
    }
  }

  ctx.putImageData(img, 0, 0)
}
