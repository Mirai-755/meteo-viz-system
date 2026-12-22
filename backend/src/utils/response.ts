/**
 * 统一响应与业务错误封装
 */
import type { ApiResponse } from '../types.js'

/** 业务错误（携带 HTTP 状态码与错误码） */
export class BizError extends Error {
  httpStatus: number
  code: number

  constructor(httpStatus: number, code: number, message: string) {
    super(message)
    this.name = 'BizError'
    this.httpStatus = httpStatus
    this.code = code
  }
}

export function ok<T>(data: T, message = 'ok'): ApiResponse<T> {
  return { code: 0, message, data }
}

export function fail(code: number, message: string): ApiResponse<null> {
  return { code, message, data: null }
}
