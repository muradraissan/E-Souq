import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/errors.js";
import { fail } from "../lib/respond.js";
import { logger } from "../lib/logger.js";

export function notFoundHandler(req: Request, res: Response): void {
  fail(req, res, "RESOURCE_001");
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    const details: Record<string, string> = {};
    for (const issue of err.issues) {
      const path = issue.path.join(".") || "_";
      if (!details[path]) details[path] = issue.message;
    }
    fail(req, res, "VALIDATION_001", { details });
    return;
  }
  if (err instanceof AppError) {
    fail(req, res, err.code, { message: err.message, ...(err.details ? { details: err.details } : {}) });
    return;
  }
  logger.error({ err, requestId: req.requestId }, "unhandled error");
  fail(req, res, "INTERNAL_001");
}
