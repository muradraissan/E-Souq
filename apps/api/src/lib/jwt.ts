import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { Audience } from "@souq/shared";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";

interface AudConfig {
  secret: string;
  accessTtl: number;
  refreshTtl: number;
}

const AUD_CONFIG: Record<Audience, AudConfig> = {
  customer: {
    secret: env.JWT_CUSTOMER_SECRET,
    accessTtl: env.JWT_CUSTOMER_ACCESS_TTL,
    refreshTtl: env.JWT_CUSTOMER_REFRESH_TTL,
  },
  merchant: {
    secret: env.JWT_MERCHANT_SECRET,
    accessTtl: env.JWT_MERCHANT_ACCESS_TTL,
    refreshTtl: env.JWT_MERCHANT_REFRESH_TTL,
  },
  admin: {
    secret: env.JWT_ADMIN_SECRET,
    accessTtl: env.JWT_ADMIN_ACCESS_TTL,
    refreshTtl: env.JWT_ADMIN_REFRESH_TTL,
  },
};

export interface AccessTokenPayload extends JwtPayload {
  sub: string;     // user id
  aud: Audience;
  typ: "access";
  // role-shaped extras (e.g. merchant id) carried in `data`
  data?: Record<string, string>;
}

export interface RefreshTokenPayload extends JwtPayload {
  sub: string;
  aud: Audience;
  typ: "refresh";
  jti: string;     // refresh token id (for blocklist)
}

const issuer = "souq.iq";

function signWith(audience: Audience, payload: Omit<AccessTokenPayload, "aud" | "typ" | "iss">, ttl: number): string {
  const cfg = AUD_CONFIG[audience];
  const opts: SignOptions = { audience, expiresIn: ttl, issuer };
  return jwt.sign({ ...payload, typ: "access" }, cfg.secret, opts);
}

export function signAccessToken(audience: Audience, userId: string, data?: Record<string, string>): { token: string; expiresIn: number } {
  const cfg = AUD_CONFIG[audience];
  const token = signWith(audience, { sub: userId, ...(data ? { data } : {}) }, cfg.accessTtl);
  return { token, expiresIn: cfg.accessTtl };
}

export function signRefreshToken(audience: Audience, userId: string, jti: string): { token: string; expiresIn: number } {
  const cfg = AUD_CONFIG[audience];
  const token = jwt.sign(
    { sub: userId, typ: "refresh", jti },
    cfg.secret,
    { audience, expiresIn: cfg.refreshTtl, issuer },
  );
  return { token, expiresIn: cfg.refreshTtl };
}

/**
 * Verify an access token signed for the given audience.
 * Throws AppError(AUTH_002) if expired, AppError(AUTH_003) if invalid.
 */
export function verifyAccessToken(audience: Audience, token: string): AccessTokenPayload {
  const cfg = AUD_CONFIG[audience];
  try {
    const payload = jwt.verify(token, cfg.secret, { audience, issuer }) as AccessTokenPayload;
    if (payload.typ !== "access") throw new AppError("AUTH_003");
    return payload;
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    if (err && typeof err === "object" && "name" in err) {
      const name = (err as { name: string }).name;
      if (name === "TokenExpiredError") throw new AppError("AUTH_002");
    }
    throw new AppError("AUTH_003");
  }
}

/**
 * Verify a refresh token. Audience-aware. Throws AUTH_002/AUTH_003 like access verify.
 */
export function verifyRefreshToken(audience: Audience, token: string): RefreshTokenPayload {
  const cfg = AUD_CONFIG[audience];
  try {
    const payload = jwt.verify(token, cfg.secret, { audience, issuer }) as RefreshTokenPayload;
    if (payload.typ !== "refresh") throw new AppError("AUTH_003");
    return payload;
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    if (err && typeof err === "object" && "name" in err) {
      const name = (err as { name: string }).name;
      if (name === "TokenExpiredError") throw new AppError("AUTH_002");
    }
    throw new AppError("AUTH_003");
  }
}

/**
 * Try to decode the audience from a token without verifying it. Used by /auth/refresh
 * which infers the audience from the refresh token. Returns null if unparseable.
 */
export function peekAudience(token: string): Audience | null {
  const decoded = jwt.decode(token);
  if (!decoded || typeof decoded !== "object") return null;
  const aud = (decoded as JwtPayload).aud;
  if (typeof aud !== "string") return null;
  if (aud === Audience.customer || aud === Audience.merchant || aud === Audience.admin) return aud;
  return null;
}
