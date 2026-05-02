// Storefront API client. Public endpoints — no auth required, but the
// fetcher still includes the access token if a customer happens to be
// signed in (the backend ignores it on public reads).

import { getAccessToken } from "./auth-state";
import { sessionHeader } from "./cart";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface CustomerStoreDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  banner_url: string | null;
}

export interface CustomerProductDto {
  id: string;
  store_id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  compare_at_price: number | null;
  stock: number;
  images: string[];
  is_active: boolean;
}

export interface CategoryDto {
  id: string;
  slug: string;
  name: string;
  icon_url: string | null;
  sort_order: number;
}

export interface OrderDto {
  id: string;
  order_number: string;
  store: { id: string; slug: string; name: string };
  status: string;
  payment_method: string;
  payment_status: string;
  subtotal: number;
  shipping_fee: number;
  total: number;
  shipping_address: {
    governorate: string;
    city: string;
    area: string;
    street: string;
    landmark?: string | null;
    phone: string;
  };
  notes_to_merchant: string | null;
  cancelled_reason: string | null;
  placed_at: string;
  confirmed_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  guest_name: string | null;
  guest_phone: string | null;
  items: Array<{
    id: string;
    product_id: string | null;
    name: string;
    image: string | null;
    unit_price: number;
    quantity: number;
    total_price: number;
  }>;
}

export interface CursorMeta {
  next_cursor: string | null;
  has_more: boolean;
}

interface Envelope<T> {
  data: T | null;
  error: { code: string; message: string; details?: unknown } | null;
  meta: Record<string, unknown>;
}

export class CustomerApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

function authHeader(): Record<string, string> {
  const out: Record<string, string> = {};
  const token = getAccessToken();
  if (token) out.authorization = `Bearer ${token}`;
  return out;
}

async function getJson<T, M = Record<string, unknown>>(path: string): Promise<{ data: T; meta: M }> {
  const res = await fetch(`${API}${path}`, {
    headers: { ...authHeader() },
    credentials: "include",
  });
  const body = (await res.json().catch(() => ({ error: { code: "INTERNAL_001", message: "invalid response" } }))) as Envelope<T>;
  if (body.error) throw new CustomerApiError(body.error.code, body.error.message);
  return { data: body.data as T, meta: (body.meta as unknown) as M };
}

// ───── Categories ─────────────────────────────────────────────────────

export const fetchCategories = () => getJson<{ categories: CategoryDto[] }>("/api/v1/categories");

// ───── Stores ─────────────────────────────────────────────────────────

export interface StoresListQuery { cursor?: string; limit?: number; q?: string }

export async function fetchStores(q: StoresListQuery = {}): Promise<{ stores: CustomerStoreDto[]; meta: CursorMeta }> {
  const params = new URLSearchParams();
  if (q.cursor) params.set("cursor", q.cursor);
  if (q.limit) params.set("limit", String(q.limit));
  if (q.q) params.set("q", q.q);
  const path = `/api/v1/stores${params.toString() ? `?${params.toString()}` : ""}`;
  const { data, meta } = await getJson<{ stores: CustomerStoreDto[] }, CursorMeta>(path);
  return { stores: data.stores, meta };
}

export const fetchStoreBySlug = (slug: string) =>
  getJson<{ store: CustomerStoreDto }>(`/api/v1/stores/${encodeURIComponent(slug)}`);

export interface StoreProductsQuery { cursor?: string; limit?: number; category_id?: string }

export async function fetchStoreProducts(slug: string, q: StoreProductsQuery = {}) {
  const params = new URLSearchParams();
  if (q.cursor) params.set("cursor", q.cursor);
  if (q.limit) params.set("limit", String(q.limit));
  if (q.category_id) params.set("category_id", q.category_id);
  const path = `/api/v1/stores/${encodeURIComponent(slug)}/products${params.toString() ? `?${params.toString()}` : ""}`;
  const { data, meta } = await getJson<{ products: CustomerProductDto[] }, CursorMeta>(path);
  return { products: data.products, meta };
}

// ───── Products ───────────────────────────────────────────────────────

export interface ProductsListQuery {
  cursor?: string;
  limit?: number;
  q?: string;
  category_id?: string;
  min_price?: number;
  max_price?: number;
}

export async function fetchProducts(q: ProductsListQuery = {}) {
  const params = new URLSearchParams();
  if (q.cursor) params.set("cursor", q.cursor);
  if (q.limit) params.set("limit", String(q.limit));
  if (q.q) params.set("q", q.q);
  if (q.category_id) params.set("category_id", q.category_id);
  if (q.min_price !== undefined) params.set("min_price", String(q.min_price));
  if (q.max_price !== undefined) params.set("max_price", String(q.max_price));
  const path = `/api/v1/products${params.toString() ? `?${params.toString()}` : ""}`;
  const { data, meta } = await getJson<{ products: CustomerProductDto[] }, CursorMeta>(path);
  return { products: data.products, meta };
}

export const fetchProductById = (id: string) =>
  getJson<{ product: CustomerProductDto }>(`/api/v1/products/${id}`);

// ───── Orders ─────────────────────────────────────────────────────────

export interface CheckoutBody {
  guest_name?: string;
  guest_phone?: string;
  shipping_address: {
    governorate: string;
    city: string;
    area: string;
    street: string;
    landmark?: string;
    phone: string;
  };
  payment_method: "cash_on_delivery" | "zaincash" | "kicard";
  notes_to_merchant?: string;
}

export interface CheckoutResponse {
  orders: Array<{ id: string; orderNumber: string; storeId: string; total: number }>;
  /** First gateway URL for electronic payments; null for COD. */
  redirect_url: string | null;
  /** Per-order gateway URLs — used to walk multi-store electronic checkouts sequentially. */
  pending_payments: Array<{
    order_id: string;
    order_number: string;
    payment_id: string;
    gateway_ref_id: string;
    redirect_url: string;
  }>;
}

export interface PaymentStatusDto {
  found: boolean;
  payment_status: "pending" | "paid" | "failed" | "refunded";
  payable_type: "order" | "subscription";
  order_number: string | null;
  subscription_id: string | null;
}

export const fetchPaymentStatus = async (gatewayRefId: string): Promise<PaymentStatusDto> => {
  const { data } = await getJson<PaymentStatusDto>(`/api/v1/payments/${encodeURIComponent(gatewayRefId)}/status`);
  return data;
};

export async function postCheckout(body: CheckoutBody, idempotencyKey: string): Promise<CheckoutResponse> {
  const res = await fetch(`${API}/api/v1/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
      ...sessionHeader(),
      ...authHeader(),
    },
    body: JSON.stringify(body),
    credentials: "include",
  });
  const env = (await res.json()) as Envelope<CheckoutResponse>;
  if (env.error) throw new CustomerApiError(env.error.code, env.error.message);
  return env.data as CheckoutResponse;
}

export async function fetchMyOrders(page = 1, pageSize = 20) {
  const { data, meta } = await getJson<
    { orders: OrderDto[] },
    { page: number; page_size: number; total: number; total_pages: number }
  >(`/api/v1/orders?page=${page}&page_size=${pageSize}`);
  return { orders: data.orders, meta };
}

export async function fetchOrderByNumber(orderNumber: string, guestPhone?: string): Promise<OrderDto> {
  const path = guestPhone
    ? `/api/v1/orders/${encodeURIComponent(orderNumber)}?phone=${encodeURIComponent(guestPhone)}`
    : `/api/v1/orders/${encodeURIComponent(orderNumber)}`;
  const { data } = await getJson<{ order: OrderDto }>(path);
  return data.order;
}

export async function cancelOrderApi(orderId: string, guestPhone?: string, reason?: string): Promise<void> {
  const res = await fetch(`${API}/api/v1/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...authHeader(),
      ...(guestPhone ? { "x-guest-phone": guestPhone } : {}),
    },
    body: JSON.stringify(reason ? { reason } : {}),
    credentials: "include",
  });
  const env = (await res.json()) as Envelope<{ cancelled: true }>;
  if (env.error) throw new CustomerApiError(env.error.code, env.error.message);
}
