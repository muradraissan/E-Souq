// Idempotency middleware for money-affecting POSTs (checkout, payment retry).
//
// Behavior matches /docs/api-design.md §9:
//   - First request with `Idempotency-Key`: process normally, cache the
//     status + response body for 24h keyed by (actor, key).
//   - Replay with same key + same body hash: return the cached response.
//   - Replay with same key + different body: return IDEMPOTENCY_001 (409).
//
// "Actor" is the JWT-authenticated user id when present, otherwise the
// session id from `X-Session-Id`, otherwise the client IP. This keeps
// guests' keys scoped without leaking other clients' replays.
//
// In-memory store; persisted Redis store comes in Stage 8.

import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";

interface CachedResponse {
  status: number;
  body: unknown;
  bodyHash: string;
  expiresAt: number;
}

const TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, CachedResponse>();

function purge(): void {
  const now = Date.now();
  for (const [k, v] of cache) if (v.expiresAt <= now) cache.delete(k);
}

function actorOf(req: Request): string {
  if (req.auth?.userId) return `u:${req.auth.userId}`;
  const sid = req.header("x-session-id");
  if (sid) return `s:${sid}`;
  return `ip:${req.ip ?? "0.0.0.0"}`;
}

function hashBody(body: unknown): string {
  const json = JSON.stringify(body ?? null);
  return createHash("sha256").update(json).digest("hex");
}

/**
 * Idempotency-Key middleware.
 *
 * @param required when true, missing key → VALIDATION_001 (used on /orders).
 *                 when false, missing key passes through with no caching.
 */
export function idempotency(required = true) {
  return function idempotencyMiddleware(req: Request, res: Response, next: NextFunction): void {
    const key = req.header("idempotency-key");
    if (!key) {
      if (required) {
        return next(new AppError("VALIDATION_001", "Idempotency-Key header is required"));
      }
      return next();
    }

    purge();
    const storeKey = `${actorOf(req)}:${key}`;
    const bodyHash = hashBody(req.body);
    const existing = cache.get(storeKey);

    if (existing) {
      if (existing.bodyHash !== bodyHash) {
        return next(new AppError("IDEMPOTENCY_001"));
      }
      // Replay — return the cached response verbatim.
      res.status(existing.status).json(existing.body);
      return;
    }

    // First-time: wrap res.json so we can capture the eventual response.
    const originalJson = res.json.bind(res);
    (res.json as unknown) = (body: unknown): Response => {
      const status = res.statusCode || 200;
      // Only cache 2xx — never replay an error and trick the client into
      // thinking a duplicate succeeded.
      if (status >= 200 && status < 300) {
        cache.set(storeKey, {
          status,
          body,
          bodyHash,
          expiresAt: Date.now() + TTL_MS,
        });
      }
      return originalJson(body);
    };

    next();
  };
}

export function __resetIdempotencyForTests(): void {
  cache.clear();
}
