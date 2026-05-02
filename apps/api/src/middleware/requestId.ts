import type { NextFunction, Request, Response } from "express";
import { ulid } from "ulid";

declare module "express-serve-static-core" {
  interface Request {
    requestId?: string;
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const id = `req_${ulid()}`;
  req.requestId = id;
  res.setHeader("x-request-id", id);
  next();
}
