import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Audience } from "@souq/shared";
import { verifyAccessToken, type AccessTokenPayload } from "../lib/jwt.js";
import { AppError } from "../lib/errors.js";

declare module "express-serve-static-core" {
  interface Request {
    auth?: {
      userId: string;
      audience: Audience;
      data?: Record<string, string>;
    };
  }
}

const COOKIE_NAME = "souq_access_token";

function extractToken(req: Request): string | null {
  const header = req.header("authorization");
  if (header && header.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim();
  }
  const cookieToken = (req.cookies && req.cookies[COOKIE_NAME]) as string | undefined;
  if (cookieToken) return cookieToken;
  return null;
}

function verifyAndAttach(audience: Audience): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = extractToken(req);
    if (!token) return next(new AppError("AUTH_003"));
    let payload: AccessTokenPayload;
    try {
      payload = verifyAccessToken(audience, token);
    } catch (err) {
      // Wrong-audience tokens fail signature verification → AUTH_003 from jwt lib.
      // Surface as AUTH_004 only if signature is valid for some other audience.
      // Cheap heuristic: try the other two audiences; if any verifies, it's a wrong-audience.
      const others = (Object.values(Audience) as Audience[]).filter((a) => a !== audience);
      for (const other of others) {
        try {
          verifyAccessToken(other, token);
          return next(new AppError("AUTH_004"));
        } catch {
          // ignore; not signed for this audience either
        }
      }
      return next(err);
    }
    req.auth = {
      userId: payload.sub,
      audience,
      ...(payload.data ? { data: payload.data } : {}),
    };
    next();
  };
}

export const requireCustomer = verifyAndAttach(Audience.customer);
export const requireMerchant = verifyAndAttach(Audience.merchant);
export const requireAdmin = verifyAndAttach(Audience.admin);
