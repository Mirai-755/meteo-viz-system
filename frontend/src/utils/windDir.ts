/**
 * 中文风向 -> 角度（度，0=北，顺时针）。
 * 用于风向标箭头的旋转（箭头尖端默认朝上=北，rotate 后指向对应方向）。
 * 风向语义：箭头指向「风来的方向」（气象风向标惯例），如「南风」箭头朝南。
 */
export function windDirAngle(dir: string): number {
  if (!dir) return 0
  if (dir.includes('东北')) return 45
  if (dir.includes('东南')) return 135
  if (dir.includes('西南')) return 225
  if (dir.includes('西北')) return 315
  if (dir.includes('北')) return 0
  if (dir.includes('东')) return 90
  if (dir.includes('南')) return 180
  if (dir.includes('西')) return 270
  return 0
}
