// Cookie names + helpers used by the Next route handlers under app/api/auth/*.
// Cookies are HTTP-only Secure SameSite=Lax; the access token lives only in the
// browser's memory mirror (auth-state.ts). The refresh token lives only in cookies.

import type { Audience } from "@souq/shared";

export const COOKIE_ACCESS = "souq_access_token";
export const COOKIE_REFRESH = "souq_refresh_token";
export const COOKIE_AUDIENCE = "souq_audience";

export interface CookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge?: number;
}

export function cookieOptions(maxAgeSeconds?: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(maxAgeSeconds ? { maxAge: maxAgeSeconds } : {}),
  };
}

// Audience cookie is readable on the server during SSR (in middleware.ts) but not by JS.
// It carries no sensitive info — just which portal this session belongs to.
export function audienceCookieOptions(maxAgeSeconds: number): CookieOptions {
  return cookieOptions(maxAgeSeconds);
}

export type { Audience };
