/**
 * 简单 TTL 缓存（内存 Map + 惰性淘汰），用于上游数据缓存。
 */
export class TtlCache<T> {
  private store = new Map<string, { expiresAt: number; value: T }>()

  constructor(private ttlMs: number) {}

  get(key: string): T | undefined {
    const hit = this.store.get(key)
    if (!hit) return undefined
    if (Date.now() > hit.expiresAt) {
      this.store.delete(key)
      return undefined
    }
    return hit.value
  }

  set(key: string, value: T): void {
    this.store.set(key, { expiresAt: Date.now() + this.ttlMs, value })
  }

  has(key: string): boolean {
    return this.get(key) !== undefined
  }

  /** 清理已过期条目，返回清理数量 */
  sweep(): number {
    const now = Date.now()
    let removed = 0
    for (const [k, v] of this.store) {
      if (now > v.expiresAt) {
        this.store.delete(k)
        removed++
      }
    }
    return removed
  }

  get size(): number {
    return this.store.size
  }
}

/** 并发受限的任务执行器（用于实况总览的批量抓取） */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let cursor = 0
  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await fn(items[index])
    }
  }
  const workers: Promise<void>[] = []
  const n = Math.max(1, Math.min(concurrency, items.length))
  for (let i = 0; i < n; i++) workers.push(worker())
  await Promise.all(workers)
  return results
}
