// Route-group guards.
// - /merchant/* (except login/register/login/pending) → require audience="merchant"
// - /admin/* (except login)                          → require audience="admin"
// - Customer routes that need auth: /orders/* and /checkout/* → require audience="customer"
//
// We don't try to verify the JWT here (no shared secret access in middleware).
// Instead we trust the audience cookie's presence as a soft gate; the API still
// re-verifies every request, so a forged cookie cannot escalate privilege — it just
// gets a 401 and is bounced back here on the next nav.

import { NextResponse, type NextRequest } from "next/server";

const COOKIE_AUDIENCE = "souq_audience";
const COOKIE_ACCESS = "souq_access_token";

const MERCHANT_PUBLIC = ["/merchant/login", "/merchant/register", "/merchant/login/pending"];
const ADMIN_PUBLIC = ["/admin/login"];
const CUSTOMER_PROTECTED_PREFIXES = ["/orders", "/checkout"];

function isProtectedCustomer(pathname: string): boolean {
  return CUSTOMER_PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export function middleware(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;
  const audience = req.cookies.get(COOKIE_AUDIENCE)?.value ?? null;
  const hasAccess = !!req.cookies.get(COOKIE_ACCESS)?.value;

  // Merchant
  if (pathname.startsWith("/merchant")) {
    if (MERCHANT_PUBLIC.includes(pathname)) return NextResponse.next();
    if (audience !== "merchant" || !hasAccess) {
      const url = req.nextUrl.clone();
      url.pathname = "/merchant/login";
      url.searchParams.set("from", pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Admin
  if (pathname.startsWith("/admin")) {
    if (ADMIN_PUBLIC.includes(pathname)) return NextResponse.next();
    if (audience !== "admin" || !hasAccess) {
      const url = req.nextUrl.clone();
      url.pathname = "/admin/login";
      url.searchParams.set("from", pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Customer-protected
  if (isProtectedCustomer(pathname)) {
    if (audience !== "customer" || !hasAccess) {
      const url = req.nextUrl.clone();
      url.pathname = "/auth/otp";
      url.searchParams.set("from", pathname);
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/merchant/:path*",
    "/admin/:path*",
    "/orders/:path*",
    "/checkout/:path*",
  ],
};
