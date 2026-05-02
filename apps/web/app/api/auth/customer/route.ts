// Route handler that proxies customer auth (OTP send + verify) to the backend
// and, on verify, sets HTTP-only cookies for refresh + audience.
//
// POST /api/auth/customer with body { action: "send", phone }      → forwards to /auth/customer/otp/send
// POST /api/auth/customer with body { action: "verify", phone, code } → forwards to /auth/customer/otp/verify and sets cookies
//
// Returns the backend response body verbatim. Access token is returned in the JSON body
// so the client can mirror it in memory; refresh token is set as HTTP-only cookie only.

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
  if (action === "send") backendPath = "/api/v1/auth/customer/otp/send";
  else if (action === "verify") backendPath = "/api/v1/auth/customer/otp/verify";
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

  if (action === "verify" && upstream.ok && upstreamBody?.data?.tokens) {
    const t = upstreamBody.data.tokens;
    res.cookies.set(COOKIE_ACCESS, t.access, cookieOptions(t.access_expires_in));
    res.cookies.set(COOKIE_REFRESH, t.refresh, cookieOptions(60 * 60 * 24 * 30));
    res.cookies.set(COOKIE_AUDIENCE, "customer", cookieOptions(60 * 60 * 24 * 30));
  }
  return res;
}
