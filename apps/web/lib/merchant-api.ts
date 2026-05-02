// Thin wrappers for the merchant-facing endpoints.
// Each function returns the unwrapped `data` payload and throws ApiClientError
// on error responses, so pages can `try/catch` per case.

import { apiDelete, apiGet, apiPatch, apiPost } from "./api-client";
import { getAccessToken } from "./auth-state";

export interface StoreDto {
  id: string;
  merchant_id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  banner_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CategoryDto {
  id: string;
  slug: string;
  name: string;
  icon_url: string | null;
  sort_order: number;
}

export interface ProductDto {
  id: string;
  store_id: string;
  merchant_id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  compare_at_price: number | null;
  stock: number;
  images: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PageMeta {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface SubscriptionDto {
  id: string;
  status: "trial" | "active" | "past_due" | "expired" | "cancelled";
  starts_at: string;
  expires_at: string;
  days_remaining: number;
  auto_renew: boolean;
  plan: { id: string; code: string; name: string; price_monthly: number };
}

// ----- Store --------------------------------------------------------------

export const fetchStore = () => apiGet<{ store: StoreDto }>("/api/v1/merchant/store");
export const createStore = (body: { name: string; slug: string; description?: string }) =>
  apiPost<{ store: StoreDto }>("/api/v1/merchant/store", body);
export const updateStore = (body: Partial<{
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  isActive: boolean;
}>) => apiPatch<{ store: StoreDto }>("/api/v1/merchant/store", body);

export const checkSlug = (slug: string) =>
  apiGet<{ slug: string; available: boolean }>(
    `/api/v1/merchant/store/slug-check?slug=${encodeURIComponent(slug)}`,
  );

// ----- Categories ---------------------------------------------------------

export const fetchCategories = () =>
  apiGet<{ categories: CategoryDto[] }>("/api/v1/merchant/categories");

// ----- Products -----------------------------------------------------------

export interface ListProductsQuery {
  page?: number;
  page_size?: number;
  category_id?: string;
  is_active?: boolean;
  q?: string;
}

export interface ListProductsResponse {
  products: ProductDto[];
  meta: PageMeta;
}

export async function listProducts(q: ListProductsQuery = {}): Promise<ListProductsResponse> {
  const params = new URLSearchParams();
  if (q.page) params.set("page", String(q.page));
  if (q.page_size) params.set("page_size", String(q.page_size));
  if (q.category_id) params.set("category_id", q.category_id);
  if (q.is_active !== undefined) params.set("is_active", String(q.is_active));
  if (q.q) params.set("q", q.q);
  const qs = params.toString();
  const path = `/api/v1/merchant/products${qs ? `?${qs}` : ""}`;
  // We need both data + meta here; do the raw fetch via apiGet but we built apiGet
  // to return only data. For pagination we duplicate the logic via a small fetch.
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}${path}`, {
    credentials: "include",
    headers: bearer(),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return { products: body.data.products as ProductDto[], meta: body.meta as PageMeta };
}

function bearer(): Record<string, string> {
  const token = getAccessToken();
  return token ? { authorization: `Bearer ${token}` } : {};
}

export const getProduct = (id: string) =>
  apiGet<{ product: ProductDto }>(`/api/v1/merchant/products/${id}`);

export const createProduct = (body: {
  name: string;
  description?: string;
  price: number;
  compareAtPrice?: number | null;
  stock: number;
  categoryId: string;
  images?: string[];
  isActive?: boolean;
}) => apiPost<{ product: ProductDto }>("/api/v1/merchant/products", body);

export const updateProduct = (id: string, body: Partial<{
  name: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  categoryId: string;
  images: string[];
  isActive: boolean;
}>) => apiPatch<{ product: ProductDto }>(`/api/v1/merchant/products/${id}`, body);

export const deleteProduct = (id: string) =>
  apiDelete<{ deleted: true }>(`/api/v1/merchant/products/${id}`);

export async function uploadProductImages(productId: string, files: File[]): Promise<{ uploaded: string[]; product: ProductDto }> {
  const form = new FormData();
  for (const f of files) form.append("images", f);
  const res = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/merchant/products/${productId}/images`,
    {
      method: "POST",
      body: form,
      credentials: "include",
      headers: bearer(),
    },
  );
  const body = await res.json();
  if (body.error) {
    const msg = body.error.message ?? "فشل رفع الصور";
    const details = body.error.details ? ` (${JSON.stringify(body.error.details)})` : "";
    throw new Error(`${msg}${details}`);
  }
  return { uploaded: body.data.uploaded as string[], product: body.data.product as ProductDto };
}

// ----- Subscription -------------------------------------------------------

export const fetchSubscription = () =>
  apiGet<{ subscription: SubscriptionDto | null }>("/api/v1/merchant/subscription");

export interface RenewSubscriptionResponse {
  payment_id: string;
  gateway_ref_id: string;
  redirect_url: string;
  expires_at: string;
}

export async function renewSubscription(
  paymentMethod: "zaincash" | "kicard",
  idempotencyKey: string,
): Promise<RenewSubscriptionResponse> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/merchant/subscription/renew`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
      ...bearer(),
    },
    body: JSON.stringify({ payment_method: paymentMethod }),
    credentials: "include",
  });
  const body = await res.json();
  if (body.error) {
    const err = new Error(body.error.message ?? "خطأ") as Error & { code?: string };
    err.code = body.error.code;
    throw err;
  }
  return body.data as RenewSubscriptionResponse;
}
