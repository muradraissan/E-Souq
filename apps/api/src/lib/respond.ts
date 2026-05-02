import type { Request, Response } from "express";
import type { ApiMeta, ApiMetaBase, ApiResponse } from "@souq/shared";
import { ERROR_HTTP_STATUS, ERROR_MESSAGES_AR, type ErrorCode } from "@souq/shared";

function baseMeta(req: Request): ApiMetaBase {
  const requestId = (req as Request & { requestId?: string }).requestId ?? "req_unknown";
  return {
    request_id: requestId,
    timestamp: new Date().toISOString(),
  };
}

export function ok<T, M extends ApiMeta = ApiMetaBase>(
  req: Request,
  res: Response,
  data: T,
  metaExtra?: Partial<M>,
  status = 200,
): Response {
  const body: ApiResponse<T, M> = {
    data,
    error: null,
    meta: { ...baseMeta(req), ...(metaExtra as object) } as M,
  };
  return res.status(status).json(body);
}

export function fail(
  req: Request,
  res: Response,
  code: ErrorCode,
  options?: { message?: string; details?: Record<string, unknown>; status?: number },
): Response {
  const body: ApiResponse<null, ApiMetaBase> = {
    data: null,
    error: {
      code,
      message: options?.message ?? ERROR_MESSAGES_AR[code],
      ...(options?.details ? { details: options.details } : {}),
    },
    meta: baseMeta(req),
  };
  const status = options?.status ?? ERROR_HTTP_STATUS[code];
  return res.status(status).json(body);
}
