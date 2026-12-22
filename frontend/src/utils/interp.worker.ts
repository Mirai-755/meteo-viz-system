/**
 * 插值 + 上色 Web Worker（P0 根治方案）。
 *
 * 主线程只传入「站点 / 色带 / 目标尺寸」，worker 内部完成插值、值域平滑与上色，
 * 用 OffscreenCanvas + transferToImageBitmap() 零拷贝回传 ImageBitmap，连 PNG 编码都省掉，
 * 主线程零阻塞。
 *
 * 由 Vite 原生打包：
 *   new Worker(new URL('./interp.worker.ts', import.meta.url), { type: 'module' })
 */
import { buildColorLut, clampRasterSize, colorizeField, interpolateField } from './interpolate'
import type { Station } from './interpolate'

/** 与 interpClient 约定的消息协议（worker 侧仅消费 render 请求） */
interface RenderRequest {
  id: number
  type: 'render'
  stations: Station[]
  colors: string[]
  width: number
  height: number
}
interface RenderOk {
  id: number
  type: 'result'
  bitmap: ImageBitmap
  min: number
  max: number
}
interface RenderErr {
  id: number
  type: 'error'
  message: string
}

/**
 * 用自定义最小 scope 类型，避免 tsconfig 中 DOM lib 与 WebWorker lib 的
 * self / postMessage 签名冲突（DOM 的 postMessage 带 targetOrigin，worker 带 transfer）。
 */
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<RenderRequest>) => void) | null
  postMessage(msg: RenderOk | RenderErr, transfer?: Transferable[]): void
}

scope.onmessage = (e) => {
  const { id, type, stations, colors, width, height } = e.data
  if (type !== 'render') return
  try {
    const result = render(stations, colors, width, height)
    if (!result) {
      scope.postMessage({ id, type: 'error', message: 'empty stations or colors' })
      return
    }
    // transferToImageBitmap 返回的 ImageBitmap 是可转移对象，走零拷贝
    scope.postMessage(
      { id, type: 'result', bitmap: result.bitmap, min: result.min, max: result.max },
      [result.bitmap],
    )
  } catch (err) {
    scope.postMessage({
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    })
  }
}

function render(
  stations: Station[],
  colors: string[],
  width: number,
  height: number,
): { bitmap: ImageBitmap; min: number; max: number } | null {
  if (!stations.length || !colors.length) return null
  const { w, h } = clampRasterSize(width, height)

  const field = interpolateField(stations, w, h)
  if (!field) return null
  const lut = buildColorLut(colors)

  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  colorizeField(ctx, field, lut, w, h)

  return { bitmap: canvas.transferToImageBitmap(), min: field.min, max: field.max }
}
