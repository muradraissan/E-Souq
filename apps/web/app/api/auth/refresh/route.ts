// POST /api/auth/refresh — reads HTTP-only refresh cookie, calls backend, rewrites cookies,
// returns new access token in body so the client can update its memory mirror.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_ACCESS, COOKIE_AUDIENCE, COOKIE_REFRESH, cookieOptions } from "@/lib/auth-cookies";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function POST(): Promise<NextResponse> {
  const jar = cookies();
  const refresh = jar.get(COOKIE_REFRESH)?.value;
  if (!refresh) {
    return NextResponse.json(
      { data: null, error: { code: "AUTH_003", message: "no refresh token" }, meta: {} },
      { status: 401 },
    );
  }
  const upstream = await fetch(`${API}/api/v1/auth/refresh`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  const upstreamBody = await upstream.json();
  const res = NextResponse.json(upstreamBody, { status: upstream.status });

  if (upstream.ok && upstreamBody?.data?.tokens) {
    const t = upstreamBody.data.tokens;
    const audience = t.audience as string;
    const refreshTtl = audience === "merchant" ? 60 * 60 * 24 * 14
      : audience === "admin" ? 60 * 60 * 24 * 7
      : 60 * 60 * 24 * 30;
    res.cookies.set(COOKIE_ACCESS, t.access, cookieOptions(t.access_expires_in));
    res.cookies.set(COOKIE_REFRESH, t.refresh, cookieOptions(refreshTtl));
    res.cookies.set(COOKIE_AUDIENCE, audience, cookieOptions(refreshTtl));
  } else if (upstream.status === 401 || upstream.status === 403) {
    // Refresh failed — clear everything so middleware will redirect on next nav
    res.cookies.delete(COOKIE_ACCESS);
    res.cookies.delete(COOKIE_REFRESH);
    res.cookies.delete(COOKIE_AUDIENCE);
  }
  return res;
}
