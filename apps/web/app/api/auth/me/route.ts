// Reads the audience cookie and proxies to the appropriate backend /me endpoint
// using the access cookie. Used by useAuth hooks to hydrate after page reload.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_ACCESS, COOKIE_AUDIENCE } from "@/lib/auth-cookies";

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function GET(): Promise<NextResponse> {
  const jar = cookies();
  const audience = jar.get(COOKIE_AUDIENCE)?.value;
  const access = jar.get(COOKIE_ACCESS)?.value;
  if (!audience || !access) {
    return NextResponse.json(
      { data: null, error: { code: "AUTH_003", message: "not authenticated" }, meta: {} },
      { status: 401 },
    );
  }
  if (audience !== "customer" && audience !== "merchant" && audience !== "admin") {
    return NextResponse.json(
      { data: null, error: { code: "AUTH_003", message: "invalid audience" }, meta: {} },
      { status: 401 },
    );
  }
  const upstream = await fetch(`${API}/api/v1/auth/${audience}/me`, {
    headers: { authorization: `Bearer ${access}` },
  });
  const body = await upstream.json();
  return NextResponse.json(body, { status: upstream.status });
}
