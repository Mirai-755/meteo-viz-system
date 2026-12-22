/**
 * 插值栅格渲染客户端（主线程侧）。
 *
 * 把插值 + 上色委托给 Web Worker（interp.worker.ts），主线程只收 ImageBitmap。
 * 通过 new Worker(new URL('./interp.worker.ts', import.meta.url), { type: 'module' })
 * 由 Vite 原生打包 worker 为独立 chunk。
 *
 * 兜底：若环境不支持 Worker/OffscreenCanvas，或 worker 运行时报错，回退到主线程
 * 同步上色（复用同一套纯计算函数），保证功能不回归。
 */
import { buildColorLut, clampRasterSize, colorizeField, interpolateField } from './interpolate'
import type { Station } from './interpolate'

export interface RasterBitmapResult {
  bitmap: ImageBitmap
  min: number
  max: number
}

interface RenderRequest {
  id: number
  type: 'render'
  stations: Station[]
  colors: string[]
  width: number
  height: number
}

interface RenderResponseOk {
  id: number
  type: 'result'
  bitmap: ImageBitmap
  min: number
  max: number
}
interface RenderResponseErr {
  id: number
  type: 'error'
  message: string
}
type RenderResponse = RenderResponseOk | RenderResponseErr

interface PendingEntry {
  resolve: (r: RasterBitmapResult) => void
  reject: (e: Error) => void
  stations: Station[]
  colors: string[]
  width: number
  height: number
}

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, PendingEntry>()

/** 环境是否具备 worker + OffscreenCanvas 零拷贝路径 */
function canUseWorker(): boolean {
  return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./interp.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<RenderResponse>) => {
      const msg = e.data
      if (!msg || typeof msg.id !== 'number') return
      const p = pending.get(msg.id)
      if (!p) return
      pending.delete(msg.id)
      if (msg.type === 'error') {
        fallback(p)
      } else {
        p.resolve({ bitmap: msg.bitmap, min: msg.min, max: msg.max })
      }
    }
    worker.onerror = () => {
      // worker 崩了：所有挂起请求回退主线程
      const entries = Array.from(pending.values())
      pending.clear()
      for (const p of entries) fallback(p)
    }
  }
  return worker
}

/** 主线程兜底上色（复用同一套纯计算，再转 ImageBitmap 供 canvas overlay 绘制） */
function fallback(p: PendingEntry): void {
  try {
    const { w, h } = clampRasterSize(p.width, p.height)
    const field = interpolateField(p.stations, w, h)
    if (!field) {
      p.reject(new Error('empty stations'))
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      p.reject(new Error('no 2d context'))
      return
    }
    colorizeField(ctx, field, buildColorLut(p.colors), w, h)
    createImageBitmap(canvas).then(
      (bitmap) => p.resolve({ bitmap, min: field.min, max: field.max }),
      p.reject,
    )
  } catch (err) {
    p.reject(err instanceof Error ? err : new Error(String(err)))
  }
}

/**
 * 异步生成插值栅格位图。
 * @returns 主线程零阻塞（worker 路径）；返回的 ImageBitmap 需由调用方在绘制后 close 释放。
 */
export function renderInterpRasterAsync(
  stations: Station[],
  colors: string[],
  width: number,
  height: number,
): Promise<RasterBitmapResult> {
  const { w, h } = clampRasterSize(width, height)
  const base: Omit<PendingEntry, 'resolve' | 'reject'> = { stations, colors, width: w, height: h }

  return new Promise<RasterBitmapResult>((resolve, reject) => {
    if (!canUseWorker()) {
      fallback({ ...base, resolve, reject })
      return
    }
    let wkr: Worker
    try {
      wkr = getWorker()
    } catch {
      fallback({ ...base, resolve, reject })
      return
    }
    const id = ++seq
    pending.set(id, { ...base, resolve, reject })
    const req: RenderRequest = { id, type: 'render', stations, colors, width: w, height: h }
    wkr.postMessage(req)
  })
}

/** 卸载时释放 worker 与挂起请求 */
export function disposeInterpWorker(): void {
  if (worker) {
    worker.terminate()
    worker = null
  }
  pending.clear()
}
