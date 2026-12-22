/**
 * Axios 实例与统一请求封装
 * 统一响应结构 { code, message, data }，code === 0 为成功。
 */
import axios, { AxiosError } from 'axios'
import type { ApiResponse } from '@/types/weather'

/** 是否启用 Mock 模式（无后端演示） */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'

const http = axios.create({
  baseURL: '/api',
  timeout: 8000,
  headers: { 'Content-Type': 'application/json' },
})

/** 统一错误对象，携带可展示的 message */
export class ApiError extends Error {
  code: number
  constructor(code: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

/** 请求后端接口，成功返回 data；失败抛出 ApiError */
export async function request<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  try {
    const res = await http.get<ApiResponse<T>>(url, { params })
    const body = res.data
    if (body && body.code === 0) return body.data
    throw new ApiError(body?.code ?? -1, body?.message ?? '服务响应异常')
  } catch (e) {
    if (e instanceof ApiError) throw e
    const err = e as AxiosError
    if (err.response) {
      const data = err.response.data as Partial<ApiResponse<unknown>> | undefined
      throw new ApiError(err.response.status, data?.message ?? `请求失败（${err.response.status}）`)
    }
    if (err.code === 'ECONNABORTED') throw new ApiError(-2, '请求超时，请稍后重试')
    throw new ApiError(-3, '网络异常，请检查网络连接后重试')
  }
}

/**
 * 带 Mock 降级的请求封装：
 * - USE_MOCK = true  时直接走本地 Mock（无后端演示模式）
 * - USE_MOCK = false 时请求真实后端，失败时若提供了 mock 则降级兜底
 */
export async function withFallback<T>(
  real: () => Promise<T>,
  mock: () => Promise<T>,
): Promise<T> {
  if (USE_MOCK) return mock()
  try {
    return await real()
  } catch {
    // 后端不可用时降级到 Mock，保证页面可用（联调后可通过 VITE_USE_MOCK=false 关闭）
    return mock()
  }
}
