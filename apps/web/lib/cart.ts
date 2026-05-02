// Cart client. Owns the X-Session-Id lifecycle for guests and wraps the
// /cart endpoints. Authenticated calls just include the bearer; guest
// calls also include X-Session-Id (read from / written to localStorage).

import { getAccessToken } from "./auth-state";

const SESSION_KEY = "souq_cart_session";

export function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  let id = window.localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = (typeof crypto !== "undefined" && "randomUUID" in crypto)
      ? crypto.randomUUID()
      : `s_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function clearSessionId(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
}

export interface CartItem {
  id: string;
  product_id: string;
  quantity: number;
  price_at_add: number;
  live_price: number;
  price_changed: boolean;
  line_total: number;
  product: {
    id: string;
    store_id: string;
    name: string;
    images: string[];
    stock: number;
    is_active: boolean;
  };
}

export interface CartView {
  cart_id: string | null;
  items: CartItem[];
}

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

function headers(): Record<string, string> {
  const out: Record<string, string> = { "content-type": "application/json" };
  const token = getAccessToken();
  if (token) out.authorization = `Bearer ${token}`;
  // Always send the session id — even when authenticated. The backend
  // ignores it once it sees a JWT, but it lets the OTP verify handler
  // discover the prior guest session and merge.
  const sid = getOrCreateSessionId();
  if (sid) out["x-session-id"] = sid;
  return out;
}

async function unwrap<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({ error: { code: "INTERNAL_001", message: "invalid response" } }));
  if (body.error) {
    const err = new Error(body.error.message ?? "خطأ") as Error & { code?: string };
    err.code = body.error.code;
    throw err;
  }
  return body.data as T;
}

export async function fetchCart(): Promise<CartView> {
  const res = await fetch(`${API}/api/v1/cart`, { headers: headers(), credentials: "include" });
  return unwrap<CartView>(res);
}

export async function addToCart(productId: string, quantity: number): Promise<{ item: CartItem }> {
  const res = await fetch(`${API}/api/v1/cart/items`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ product_id: productId, quantity }),
    credentials: "include",
  });
  return unwrap<{ item: CartItem }>(res);
}

export async function updateCartItem(itemId: string, quantity: number): Promise<{ item: CartItem }> {
  const res = await fetch(`${API}/api/v1/cart/items/${itemId}`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify({ quantity }),
    credentials: "include",
  });
  return unwrap<{ item: CartItem }>(res);
}

export async function removeCartItem(itemId: string): Promise<void> {
  const res = await fetch(`${API}/api/v1/cart/items/${itemId}`, {
    method: "DELETE",
    headers: headers(),
    credentials: "include",
  });
  await unwrap<{ removed: true }>(res);
}

export async function clearCart(): Promise<void> {
  const res = await fetch(`${API}/api/v1/cart/clear`, {
    method: "POST",
    headers: headers(),
    credentials: "include",
  });
  await unwrap<{ cleared: true }>(res);
}

export function sessionHeader(): Record<string, string> {
  return { "x-session-id": getOrCreateSessionId() };
}
