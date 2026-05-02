// Merchant auth proxy: register or login.
// POST { action: "register", ... }  → /auth/merchant/register
// POST { action: "login", phone, password } → /auth/merchant/login

import { NextResponse } from "next/server";
import { COOKIE_ACCESS, COOKIE_AUDIENCE, COOKIE_REFRESH, cookieOptions } from "@/lib/auth-cookies";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function POST(req: Request): Promise<NextResponse> {
  let body: { action?: string } & Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ data: null, error: { code: "VALIDATION_001", message: "invalid body" }, meta: {} }, { status: 400 });
  }

  const action = body.action;
  let backendPath: string;
  if (action === "register") backendPath = "/api/v1/auth/merchant/register";
  else if (action === "login") backendPath = "/api/v1/auth/merchant/login";
  else {
    return NextResponse.json({ data: null, error: { code: "VALIDATION_001", message: "unknown action" }, meta: {} }, { status: 400 });
  }

  const { action: _unused, ...forward } = body;
  const upstream = await fetch(`${API}${backendPath}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(forward),
  });
  const upstreamBody = await upstream.json();

  const res = NextResponse.json(upstreamBody, { status: upstream.status });

  if (action === "login" && upstream.ok && upstreamBody?.data?.tokens) {
    const t = upstreamBody.data.tokens;
    res.cookies.set(COOKIE_ACCESS, t.access, cookieOptions(t.access_expires_in));
    res.cookies.set(COOKIE_REFRESH, t.refresh, cookieOptions(60 * 60 * 24 * 14));
    res.cookies.set(COOKIE_AUDIENCE, "merchant", cookieOptions(60 * 60 * 24 * 14));
  }
  return res;
}
