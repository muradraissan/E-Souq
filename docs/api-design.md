# Souq — API Design

REST over HTTPS. JSON bodies and responses. All endpoints under `/api/v1`. Express + TypeScript backend in `apps/api`.

## 1. Conventions

- **Base URL**: `https://api.souq.iq/api/v1` (production); `http://localhost:4000/api/v1` (dev).
- **Versioning**: URL path. `v1` is the only version for the foreseeable future. Breaking changes go to `v2`.
- **Methods**: `GET` (read), `POST` (create or non-CRUD action), `PATCH` (partial update), `DELETE` (soft delete on supported resources).
- **Resource paths**: plural nouns, kebab-case. Nested at most one level.
- **IDs**: UUID v4 in all paths. Order tracking also accepts `order_number` (`SOUQ-2026-000123`).
- **Locale**: All response copy is Arabic. No `Accept-Language` negotiation.
- **Times**: ISO 8601 UTC (`2026-05-02T10:30:00Z`). Web layer formats per `Asia/Baghdad`.
- **Money**: Returned as numbers in IQD with up to 2 decimals (`15000.00`). Currency always `IQD`.
- **Casing**: Request and response JSON uses `snake_case` keys to match SQL columns; the TS client maps to camelCase.

## 2. Authentication

Three audiences with isolated JWT secrets. Tokens carry an `aud` claim matching the audience. A token signed for one audience cannot be replayed against another — the secret differs, so signature verification fails before the claim is even read.

| Audience | Login | Access TTL | Refresh TTL | `aud` |
|---|---|---|---|---|
| Customer | OTP via SMS | 7d | 30d | `customer` |
| Merchant | Phone + password | 1h | 14d | `merchant` |
| Admin | Phone + password | 30m | 7d | `admin` |

Tokens are accepted in **either** `Authorization: Bearer <token>` **or** `souq_access_token` (HTTP-only, Secure, SameSite=Lax cookie). Cookie is used by Next.js middleware for SSR; header is used by client-side fetches.

### Auth endpoints

| Method | Path | Body / Notes |
|---|---|---|
| POST | `/auth/customer/otp/send` | `{ phone }`. 6-digit code, 5-minute expiry. Rate-limited 3/min/phone, 10/hour/phone. In `DEMO_MODE`, returns the OTP in response (default `false` in prod). |
| POST | `/auth/customer/otp/verify` | `{ phone, code }`. Creates user on first verify. Returns `{ access, refresh, user }`. |
| POST | `/auth/merchant/register` | `{ phone, password, full_name, business_name, business_phone?, business_address?, national_id_number? }`. Creates `users(role='merchant')` + `merchants(verification_status='pending')`. Returns user only — no token until verified. |
| POST | `/auth/merchant/login` | `{ phone, password }`. Rejected if `verification_status != 'verified'` or `users.is_active = false`. |
| POST | `/auth/admin/login` | `{ phone, password }`. Admins are seeded; no public registration endpoint. |
| POST | `/auth/refresh` | `{ refresh }`. Audience inferred from refresh token. |
| POST | `/auth/logout` | Revokes the refresh token (server-side blocklist). |
| GET  | `/auth/me` | Returns the authenticated user, with merchant or admin info per audience. |

## 3. Standard Response Envelope

Every response — success or error — has the same shape:

```json
{
  "data": <T> | null,
  "error": null | {
    "code": "ERROR_CODE",
    "message": "Arabic, user-safe message",
    "details": { ... }
  },
  "meta": {
    "request_id": "req_01HXABCDEF...",
    "timestamp": "2026-05-02T10:30:00Z"
  }
}
```

Success example:

```json
{
  "data": { "id": "01HX...", "phone": "+9647XXXXXXXXX" },
  "error": null,
  "meta": { "request_id": "req_01HX...", "timestamp": "2026-05-02T10:30:00Z" }
}
```

Error example:

```json
{
  "data": null,
  "error": {
    "code": "VALIDATION_001",
    "message": "البيانات المدخلة غير صحيحة",
    "details": { "phone": "phone must match +9647XXXXXXXXX" }
  },
  "meta": { "request_id": "req_01HX...", "timestamp": "2026-05-02T10:30:00Z" }
}
```

Paginated responses extend `meta` (see §5).

HTTP status code matches semantics: `200`/`201` success, `400` validation, `401` unauthenticated, `403` forbidden, `404` not found, `409` conflict, `410` gone, `422` business-rule, `429` rate-limited, `500`/`502` server.

## 4. Error Codes

Codes are stable contracts. Adding new codes is fine; renaming is not.

| Code | HTTP | Meaning |
|---|---|---|
| `AUTH_001` | 401 | Invalid credentials |
| `AUTH_002` | 401 | Token expired |
| `AUTH_003` | 401 | Invalid or missing token |
| `AUTH_004` | 403 | Insufficient role / wrong audience |
| `AUTH_005` | 429 | OTP rate limit exceeded |
| `AUTH_006` | 400 | OTP invalid or expired |
| `VALIDATION_001` | 400 | Zod validation failure (see `details`) |
| `RESOURCE_001` | 404 | Resource not found |
| `RESOURCE_002` | 410 | Resource soft-deleted |
| `CONFLICT_001` | 409 | Unique constraint (phone, slug, etc.) |
| `IDEMPOTENCY_001` | 409 | Idempotency-Key reused with different body |
| `CART_001` | 422 | Cart is empty |
| `CART_002` | 422 | Item out of stock or insufficient stock |
| `CART_003` | 422 | Cart contains item from inactive store or unverified merchant |
| `ORDER_001` | 422 | Order cannot transition to requested status |
| `ORDER_002` | 422 | Order cannot be cancelled in its current state |
| `PAYMENT_001` | 502 | Gateway error (transient — retry safe) |
| `PAYMENT_002` | 422 | Payment declined |
| `PAYMENT_003` | 409 | Duplicate payment for same order |
| `SUBSCRIPTION_001` | 422 | Merchant subscription expired or missing |
| `SUBSCRIPTION_002` | 422 | Plan inactive or unknown |
| `STORE_001` | 422 | Store inactive or subscription not active |
| `MERCHANT_001` | 422 | Merchant not yet verified |
| `RATE_LIMIT_001` | 429 | Too many requests |
| `INTERNAL_001` | 500 | Server error |

Constants live in `packages/shared/src/errors.ts` and are imported by both web and api.

## 5. Pagination

### Cursor (public, infinite-scroll)

For: products, store listings, anything customer-facing where total counts are unhelpful and stable ordering matters.

Request:
```
GET /api/v1/products?cursor=<opaque>&limit=20
```
`limit` capped at 50. Default 20.

Response `meta`:
```json
{
  "request_id": "...",
  "timestamp": "...",
  "next_cursor": "eyJpZCI6IjAxSFgi...",
  "has_more": true
}
```

The cursor is a base64-encoded `{ id, created_at }` from the last row, used as a stable tiebreak with ordering `(created_at desc, id desc)`. Helper at `apps/api/src/lib/pagination.ts`.

### Page (admin tables with totals)

For: admin lists where totals and page-jump matter.

Request:
```
GET /api/v1/admin/orders?page=1&page_size=50&status=pending
```
`page_size` capped at 100. Default 50.

Response `meta`:
```json
{
  "request_id": "...",
  "timestamp": "...",
  "page": 1,
  "page_size": 50,
  "total": 1240,
  "total_pages": 25
}
```

## 6. Customer Endpoints

Either no auth or `aud=customer`. Stores returned by these endpoints are filtered by the visibility predicate (active subscription).

### Catalog

| Method | Path | Notes |
|---|---|---|
| GET | `/categories` | All active categories |
| GET | `/stores` | Cursor-paginated. Only stores with active subscription. `?q=` substring on store name. |
| GET | `/stores/:slug` | Store profile |
| GET | `/stores/:slug/products` | Cursor-paginated products in a store. `?category_id=` |
| GET | `/products` | Cursor-paginated. `?q=&category_id=&min_price=&max_price=` |
| GET | `/products/:id` | Detail |

### Cart

Cart resolution order: JWT (`aud=customer`) → header `X-Session-Id` (guest). One cart at a time per identifier.

| Method | Path | Body / Notes |
|---|---|---|
| GET | `/cart` | Returns current cart with items |
| POST | `/cart/items` | `{ product_id, quantity }` |
| PATCH | `/cart/items/:id` | `{ quantity }` |
| DELETE | `/cart/items/:id` | Remove |
| POST | `/cart/clear` | Empty the cart |

### Orders

| Method | Path | Body / Notes |
|---|---|---|
| POST | `/orders` | Checkout. Idempotent — `Idempotency-Key` header required. Body: `{ phone (only if guest), full_name (only if guest), shipping_address, payment_method, notes_to_merchant?, cart_session_id? (guest only) }`. Splits cart by store; returns array of created orders. |
| GET | `/orders` | Authenticated only. Customer's order history, page-paginated. |
| GET | `/orders/:order_number` | Authenticated user's order, OR guest lookup with `?phone=+9647XXXXXXXXX` matching `guest_phone`. |
| POST | `/orders/:id/cancel` | `{ reason }`. Allowed only while `status='pending'`. |

### Order status state machine (customer view)

```
pending ──cancel──> cancelled
pending ──merchant confirms──> confirmed
(no other customer-driven transitions)
```

## 7. Merchant Endpoints (`aud=merchant`)

All require `merchants.verification_status = 'verified'` and `users.is_active = true`. Endpoints that mutate live store state additionally require an active subscription; otherwise return `SUBSCRIPTION_001`.

### Store

| Method | Path | Notes |
|---|---|---|
| GET | `/merchant/store` | Own store (or 404 if not yet created) |
| POST | `/merchant/store` | Create store after subscription becomes active |
| PATCH | `/merchant/store` | Update name, slug, description, logo, banner, is_active |

### Products

| Method | Path | Notes |
|---|---|---|
| GET | `/merchant/products` | Page-paginated, filterable by category, is_active |
| POST | `/merchant/products` | Create |
| GET | `/merchant/products/:id` | Detail |
| PATCH | `/merchant/products/:id` | Update |
| DELETE | `/merchant/products/:id` | Soft delete |
| POST | `/merchant/products/:id/images` | `multipart/form-data` upload. Returns the URL list to assign to `images`. |

### Orders

| Method | Path | Notes |
|---|---|---|
| GET | `/merchant/orders` | Page-paginated. `?status=&from=&to=` |
| GET | `/merchant/orders/:id` | Detail |
| PATCH | `/merchant/orders/:id/status` | `{ status, cancelled_reason? }`. State machine enforced. |

Order status state machine (merchant):

```
pending ──┬─> confirmed ──> preparing ──> shipped ──> delivered
          └─> cancelled (with reason)
delivered ──> refunded   (admin only)
```

### Subscription

| Method | Path | Notes |
|---|---|---|
| GET | `/merchant/subscription` | Current subscription + next renewal due date |
| POST | `/merchant/subscription/renew` | `Idempotency-Key` required. Initiates a payment for the standard plan. Returns gateway redirect or COD-style instructions per Stage 5. |

### Dashboard

| Method | Path | Notes |
|---|---|---|
| GET | `/merchant/dashboard` | Aggregate counts: today/7d/30d orders, revenue, pending orders, low-stock products |

## 8. Admin Endpoints (`aud=admin`)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/dashboard` | Platform metrics |
| GET | `/admin/merchants` | Page-paginated. `?verification_status=&q=` |
| GET | `/admin/merchants/:id` | Detail with full audit trail |
| POST | `/admin/merchants/:id/verify` | Approve. Writes audit log `merchant.verified`. |
| POST | `/admin/merchants/:id/reject` | `{ reason }`. Audit log `merchant.rejected`. |
| POST | `/admin/merchants/:id/suspend` | `{ reason }`. Sets `users.is_active = false`. Audit log. |
| GET | `/admin/orders` | All orders, page-paginated, filterable |
| GET | `/admin/orders/:id` | Detail |
| POST | `/admin/orders/:id/refund` | Admin-only. Updates payment + order. Audit log `order.refunded`. |
| GET | `/admin/subscriptions` | Page-paginated. Filter by status/expiry window. |
| GET | `/admin/payments` | Page-paginated. Filter by gateway, status, date range. |
| GET | `/admin/categories` | List |
| POST | `/admin/categories` | Create |
| PATCH | `/admin/categories/:id` | Update |
| DELETE | `/admin/categories/:id` | Hard delete. Blocked if any product still references it. |
| GET | `/admin/plans` | List subscription plans |
| POST | `/admin/plans` | Create plan |
| PATCH | `/admin/plans/:id` | Update plan (price, features) |
| GET | `/admin/audit-logs` | Page-paginated. `?action=&actor_user_id=&target_type=&from=&to=` |

## 9. Idempotency

Endpoints that create money-affecting state accept `Idempotency-Key` (UUID v4 from client):

- `POST /orders`
- `POST /merchant/subscription/renew`
- Inbound payment webhooks (idempotent on `gateway_ref_id` instead of header)

Middleware (`apps/api/src/middleware/idempotency.ts`) caches `(actor_id, key) → response` for 24h.

| Scenario | Behavior |
|---|---|
| First request with key | Process normally, cache response |
| Replay with same key, same body | Return cached response, 200 |
| Replay with same key, different body | `409 IDEMPOTENCY_001` |

## 10. Webhooks (Inbound) — Stage 5

| Path | Source | Verification |
|---|---|---|
| `POST /api/v1/webhooks/zaincash` | ZainCash payment callback | HMAC signature header |
| `POST /api/v1/webhooks/kicard` | KiCard payment callback | HMAC signature header |

Webhook handlers are idempotent on `gateway_ref_id` — repeat callbacks for the same payment are safe.

## 11. Health

| Method | Path | Notes |
|---|---|---|
| GET | `/healthz` | Liveness — always 200 once the process is up |
| GET | `/readyz` | Readiness — checks `prisma.$queryRaw\`SELECT 1\`` |

Both live outside `/api/v1` (e.g. `GET /healthz`) so they're independent of API versioning.

## 12. CORS

- Allowed origins: web app domain(s) only; explicit list, not `*`.
- Allowed methods: `GET, POST, PATCH, DELETE, OPTIONS`.
- Allowed headers: `Authorization, Content-Type, X-Session-Id, Idempotency-Key`.
- Credentials enabled (cookies).

## 13. Request Lifecycle

Per the Murad standard middleware order:

```
requestId → audit → idempotency → inFlight → timeout → security → auth → routes → errorHandler
```

- `requestId` — generates a ULID, attaches to `req`, returns in `meta.request_id`, includes in every log line.
- `audit` — extracts actor info from JWT (or marks as anonymous) for downstream service writes.
- `idempotency` — handles `Idempotency-Key`.
- `inFlight` — single-flight per `(actor, route, body hash)` to deduplicate fast double-clicks.
- `timeout` — fails the request after a configurable per-route limit.
- `security` — `helmet`, body size limit, basic CORS.
- `auth` — `requireCustomer` / `requireMerchant` / `requireAdmin` per route group.
- `errorHandler` — translates Zod errors → `VALIDATION_001`, `AppError` → its declared code, anything else → `INTERNAL_001`.
