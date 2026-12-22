/**
 * 地图瓦片底图源配置（合规地图服务商：高德）
 * 采用高德公开矢量瓦片（含路网与地名注记），无需 API Key，不涉及密钥暴露。
 * 若瓦片因网络/防盗链加载失败，MapView 会自动降级为合规边界图模式。
 */
export interface TileSource {
  id: string
  label: string
  /** 瓦片 URL 模板（{z}/{x}/{y} 由 Leaflet 填充，{s} 为子域名） */
  url: string
  /** 子域名列表（对应 {s}） */
  subdomains: string[]
  attribution: string
  maxZoom: number
}

export const TILE_SOURCES: TileSource[] = [
  {
    id: 'gaode',
    label: '高德地图',
    // style=8 为「路网 + 地名注记」矢量瓦片；style=7 为纯路网
    url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
    subdomains: ['1', '2', '3', '4'],
    attribution: '© 高德地图',
    maxZoom: 18,
  },
]

export const DEFAULT_TILE_SOURCE = TILE_SOURCES[0]
