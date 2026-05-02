import {
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  ERROR_MESSAGES_AR,
  type ErrorCode,
} from "@souq/shared";

export { ERROR_CODES, ERROR_HTTP_STATUS, ERROR_MESSAGES_AR };
export type { ErrorCode };

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  public readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message?: string, details?: Record<string, unknown>) {
    super(message ?? ERROR_MESSAGES_AR[code]);
    this.code = code;
    this.status = ERROR_HTTP_STATUS[code];
    if (details) this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
