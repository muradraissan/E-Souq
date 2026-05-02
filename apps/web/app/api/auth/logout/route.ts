import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_ACCESS, COOKIE_AUDIENCE, COOKIE_REFRESH } from "@/lib/auth-cookies";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function POST(): Promise<NextResponse> {
  const jar = cookies();
  const refresh = jar.get(COOKIE_REFRESH)?.value;
  if (refresh) {
    await fetch(`${API}/api/v1/auth/logout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refresh }),
    }).catch(() => undefined);
  }
  const res = NextResponse.json({ data: { logged_out: true }, error: null, meta: {} });
  res.cookies.delete(COOKIE_ACCESS);
  res.cookies.delete(COOKIE_REFRESH);
  res.cookies.delete(COOKIE_AUDIENCE);
  return res;
}
