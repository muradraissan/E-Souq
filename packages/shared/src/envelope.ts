import type { ErrorCode } from "./errors";

export interface ApiMetaBase {
  request_id: string;
  timestamp: string; // ISO 8601 UTC
}

export interface CursorMeta extends ApiMetaBase {
  next_cursor: string | null;
  has_more: boolean;
}

export interface PageMeta extends ApiMetaBase {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export type ApiMeta = ApiMetaBase | CursorMeta | PageMeta;

export interface ApiError {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiResponse<T = unknown, M extends ApiMeta = ApiMetaBase> {
  data: T | null;
  error: ApiError | null;
  meta: M;
}

export const isErrorResponse = <T, M extends ApiMeta>(
  res: ApiResponse<T, M>,
): res is ApiResponse<T, M> & { data: null; error: ApiError } => res.error !== null;
