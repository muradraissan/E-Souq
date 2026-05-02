export interface CursorParams {
  cursor?: string;
  limit?: number;
}

export interface PageParams {
  page?: number;
  page_size?: number;
}

export const CURSOR_LIMIT_DEFAULT = 20;
export const CURSOR_LIMIT_MAX = 50;
export const PAGE_SIZE_DEFAULT = 50;
export const PAGE_SIZE_MAX = 100;
