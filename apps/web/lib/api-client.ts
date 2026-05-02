// Browser-side typed fetch wrapper.
// - Reads tokens from in-memory store (mirrored from HTTP-only cookies via /api/auth/* route handlers).
// - Sends `credentials: "include"` so cookies are forwarded on same-origin route handler calls.
// - On 401 from a backend call, single-flight refresh via /api/auth/refresh route handler, then retry.

import {
  type ApiResponse,
  type ApiError,
  type Audience,
  ERROR_CODES,
} from "@souq/shared";

import { getAccessToken, setAccessToken, clearAccessToken, getActiveAudience } from "./auth-state";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly error: ApiError;
  public readonly requestId: string;
  constructor(status: number, error: ApiError, requestId: string) {
    super(error.message);
    this.status = status;
    this.error = error;
    this.requestId = requestId;
  }
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  // Skip the auth header. Used for unauthenticated endpoints.
  noAuth?: boolean;
  // Skip auto-refresh-on-401. Used by the refresh call itself.
  noRefresh?: boolean;
  signal?: AbortSignal;
}

interface RefreshResponse {
  data: { tokens: { access: string; refresh: string; access_expires_in: number; audience: Audience } } | null;
  error: ApiError | null;
}

let refreshInFlight: Promise<boolean> | null = null;

async function callRefresh(): Promise<boolean> {
  // Single-flight guard: many parallel 401s collapse to one /api/auth/refresh call.
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) return false;
      const body = (await res.json()) as RefreshResponse;
      const access = body.data?.tokens.access;
      if (!access) return false;
      setAccessToken(access);
      return true;
    } catch {
      return false;
    } finally {
      // Allow next refresh attempt after this one completes.
      setTimeout(() => {
        refreshInFlight = null;
      }, 0);
    }
  })();
  return refreshInFlight;
}

async function doFetch<T>(path: string, options: RequestOptions): Promise<ApiResponse<T>> {
  const url = path.startsWith("http") ? path : `${API_BASE}${path}`;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...options.headers,
  };

  if (!options.noAuth) {
    const token = getAccessToken();
    if (token) headers.authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method: options.method ?? "GET",
    headers,
    credentials: "include",
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  let body: ApiResponse<T>;
  try {
    body = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(res.status, {
      code: ERROR_CODES.INTERNAL_001,
      message: "invalid response",
    }, res.headers.get("x-request-id") ?? "");
  }

  if (body.error && body.error.code === ERROR_CODES.AUTH_002 && !options.noRefresh) {
    const refreshed = await callRefresh();
    if (refreshed) {
      // Retry once with the new token
      return doFetch<T>(path, { ...options, noRefresh: true });
    }
    clearAccessToken();
  }
  // Surface SUBSCRIPTION_001 to any UI listeners (the merchant layout shows
  // a portal-wide banner). Don't redirect — the merchant should be able to
  // keep browsing read-only views.
  if (body.error && body.error.code === ERROR_CODES.SUBSCRIPTION_001) {
    notifySubscriptionExpired();
  }
  return body;
}

const subscriptionListeners = new Set<() => void>();

/** Subscribe to "merchant subscription expired" events from API responses. */
export function onSubscriptionExpired(cb: () => void): () => void {
  subscriptionListeners.add(cb);
  return () => {
    subscriptionListeners.delete(cb);
  };
}

function notifySubscriptionExpired(): void {
  for (const cb of subscriptionListeners) cb();
}

export async function apiGet<T>(path: string, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
  return unwrap(await doFetch<T>(path, { ...options, method: "GET" }));
}

export async function apiPost<T>(path: string, body?: unknown, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
  return unwrap(await doFetch<T>(path, { ...options, method: "POST", body }));
}

export async function apiPatch<T>(path: string, body?: unknown, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
  return unwrap(await doFetch<T>(path, { ...options, method: "PATCH", body }));
}

export async function apiDelete<T>(path: string, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
  return unwrap(await doFetch<T>(path, { ...options, method: "DELETE" }));
}

function unwrap<T>(response: ApiResponse<T>): T {
  if (response.error) {
    const requestId = (response.meta as { request_id?: string }).request_id ?? "";
    throw new ApiClientError(0, response.error, requestId);
  }
  if (response.data === null) {
    throw new ApiClientError(0, {
      code: ERROR_CODES.INTERNAL_001,
      message: "empty response",
    }, "");
  }
  return response.data;
}

// Audience-aware /auth/me hitting the appropriate path. Used by useAuth hooks.
export async function fetchMe(audience: Audience) {
  return apiGet<{ user: unknown; merchant?: unknown }>(
    `/api/v1/auth/${audience}/me`,
  );
}

export { getActiveAudience };
