/**
 * 半透明栅格覆盖层（Leaflet 自定义 Layer）。
 *
 * 用 <canvas> 直接承载 worker 零拷贝回传的 ImageBitmap，复用 L.ImageOverlay 的
 * 定位与缩放动画逻辑（CSS transform），彻底省去 toDataURL('image/png') 编码与 <img> URL。
 *
 * canvas 保持栅格固有分辨率（最高 960 宽），显示尺寸由 CSS 拉伸到地理 bounds，
 * 浏览器 GPU 合成负责缩放，主线程只做一次 drawImage + CSS 定位。
 */
import L from 'leaflet'

export class RasterCanvasOverlay extends L.Layer {
  private readonly canvas: HTMLCanvasElement
  private bounds: L.LatLngBounds
  private bitmap: ImageBitmap | null = null

  constructor(bounds: L.LatLngBounds) {
    super()
    this.bounds = bounds
    this.canvas = document.createElement('canvas')
    this.canvas.style.position = 'absolute'
    this.canvas.style.pointerEvents = 'none'
    this.canvas.style.opacity = '0.9'
    L.DomUtil.addClass(this.canvas, 'leaflet-image-layer')
  }

  /** 更新栅格位图（同步绘制进 canvas，随后即可 close 位图释放显存） */
  setBitmap(bitmap: ImageBitmap): this {
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return this
    if (this.bitmap) this.bitmap.close()
    this.bitmap = bitmap
    this.canvas.width = bitmap.width
    this.canvas.height = bitmap.height
    ctx.drawImage(bitmap, 0, 0)
    if (this._map) this._reset()
    return this
  }

  setBounds(bounds: L.LatLngBounds): this {
    this.bounds = bounds
    if (this._map) this._reset()
    return this
  }

  onAdd(): this {
    // 缩放动画 class 需在 _zoomAnimated 就绪后（onAdd 阶段）添加，与 L.ImageOverlay 一致
    if ((this as unknown as { _zoomAnimated?: boolean })._zoomAnimated) {
      L.DomUtil.addClass(this.canvas, 'leaflet-zoom-animated')
    }
    this.getPane()!.appendChild(this.canvas)
    this._reset()
    return this
  }

  onRemove(): this {
    L.DomUtil.remove(this.canvas)
    if (this.bitmap) {
      this.bitmap.close()
      this.bitmap = null
    }
    return this
  }

  getEvents(): { [name: string]: (event: L.LeafletEvent) => void } {
    const events: { [name: string]: (event: L.LeafletEvent) => void } = {
      zoom: this._reset,
      viewreset: this._reset,
    }
    if ((this as unknown as { _zoomAnimated?: boolean })._zoomAnimated) {
      events.zoomanim = this._animateZoom as unknown as (event: L.LeafletEvent) => void
    }
    return events
  }

  private _reset = (): void => {
    const map = this._map
    if (!map) return
    const nw = map.latLngToLayerPoint(this.bounds.getNorthWest())
    const se = map.latLngToLayerPoint(this.bounds.getSouthEast())
    const size = L.point(se.x - nw.x, se.y - nw.y)
    L.DomUtil.setPosition(this.canvas, nw)
    this.canvas.style.width = `${size.x}px`
    this.canvas.style.height = `${size.y}px`
  }

  private _animateZoom = (e: { zoom: number; center: L.LatLng }): void => {
    const map = this._map
    if (!map) return
    const scale = map.getZoomScale(e.zoom)
    const offset = (
      map as unknown as {
        _latLngBoundsToNewLayerBounds: (
          bounds: L.LatLngBounds,
          zoom: number,
          center: L.LatLng,
        ) => L.Bounds
      }
    )._latLngBoundsToNewLayerBounds(this.bounds, e.zoom, e.center).min!
    L.DomUtil.setTransform(this.canvas, offset, scale)
  }
}
