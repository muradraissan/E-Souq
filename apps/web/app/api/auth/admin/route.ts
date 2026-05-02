// Admin login proxy.
import { NextResponse } from "next/server";
import { COOKIE_ACCESS, COOKIE_AUDIENCE, COOKIE_REFRESH, cookieOptions } from "@/lib/auth-cookies";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function POST(req: Request): Promise<NextResponse> {
  const body = await req.json().catch(() => ({}));
  const upstream = await fetch(`${API}/api/v1/auth/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const upstreamBody = await upstream.json();
  const res = NextResponse.json(upstreamBody, { status: upstream.status });

  if (upstream.ok && upstreamBody?.data?.tokens) {
    const t = upstreamBody.data.tokens;
    res.cookies.set(COOKIE_ACCESS, t.access, cookieOptions(t.access_expires_in));
    res.cookies.set(COOKIE_REFRESH, t.refresh, cookieOptions(60 * 60 * 24 * 7));
    res.cookies.set(COOKIE_AUDIENCE, "admin", cookieOptions(60 * 60 * 24 * 7));
  }
  return res;
}
