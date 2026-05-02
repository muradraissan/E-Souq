// Client-only access-token store.
// The HTTP-only cookie is the durable source of truth (set by /api/auth/* route handlers).
// We mirror the access token in memory here so client-side fetches can attach it as
// `Authorization: Bearer ...` without a round-trip to read the cookie.
//
// IMPORTANT: cookies are HTTP-only — JS cannot read them. We therefore receive the
// access token in the JSON body of /api/auth/* route handlers and store it here.

import type { Audience } from "@souq/shared";

let accessToken: string | null = null;
let activeAudience: Audience | null = null;

const subscribers = new Set<() => void>();

function notify() {
  subscribers.forEach((cb) => cb());
}

export function setAccessToken(token: string): void {
  accessToken = token;
  notify();
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function clearAccessToken(): void {
  accessToken = null;
  activeAudience = null;
  notify();
}

export function setActiveAudience(audience: Audience | null): void {
  activeAudience = audience;
  notify();
}

export function getActiveAudience(): Audience | null {
  return activeAudience;
}

export function subscribeAuthState(cb: () => void): () => void {
  subscribers.add(cb);
  return () => subscribers.delete(cb);
}
