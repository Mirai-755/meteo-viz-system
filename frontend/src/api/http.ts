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

/** 请求被主动取消（AbortController）：区别于网络错误，不触发 Mock 降级、不作为错误展示 */
export class RequestCanceledError extends Error {
  constructor() {
    super('请求已取消')
    this.name = 'RequestCanceledError'
  }
}

/** 请求后端接口，成功返回 data；失败抛出 ApiError，主动取消抛出 RequestCanceledError */
export async function request<T>(
  url: string,
  params?: Record<string, unknown>,
  signal?: AbortSignal,
  /** 单请求超时（毫秒）；缺省使用实例默认 8s，总览等长耗时接口可单独放宽 */
  timeoutMs?: number,
): Promise<T> {
  try {
    const res = await http.get<ApiResponse<T>>(url, { params, signal, timeout: timeoutMs })
    const body = res.data
    if (body && body.code === 0) return body.data
    throw new ApiError(body?.code ?? -1, body?.message ?? '服务响应异常')
  } catch (e) {
    if (e instanceof ApiError) throw e
    const err = e as AxiosError
    if (axios.isCancel(err)) throw new RequestCanceledError()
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
 * - USE_MOCK = false 时请求真实后端；失败直接上抛，**不再静默降级 Mock**
 *   （否则后端故障/超时时用户会在毫无提示的情况下看到伪造数据）
 */
export async function withFallback<T>(
  real: () => Promise<T>,
  mock: () => Promise<T>,
): Promise<T> {
  if (USE_MOCK) return mock()
  return real()
}
