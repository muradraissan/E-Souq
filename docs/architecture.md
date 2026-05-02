# Souq — Architecture

Iraqi multi-vendor e-commerce MVP. Merchants pay a monthly subscription to keep their store visible to customers.

This is the Stage 1 design document. It defines the system boundaries, data flow, tech stack, and cross-cutting concerns. Subsequent stages slot into the structure described here.

## 1. System Overview

Three audiences served by one Next.js app, one Express API, one PostgreSQL database.

```
                         +---------------------+
                         |   apps/web          |
                         |   Next.js 14        |
                         |   App Router        |
                         +---------+-----------+
                                   |
       +---------------------------+---------------------------+
       |                           |                           |
   /(customer)                /(merchant)                  /(admin)
   Storefront, cart,          Store admin, products,       Verify merchants,
   guest checkout, orders     orders, subscription         categories, plans,
                                                           payments, audits
       |                           |                           |
       +---------------------------+---------------------------+
                                   |
                                   | HTTPS, JSON, JWT (audience-isolated)
                                   v
                         +---------------------+
                         |  apps/api           |
                         |  Express + TS       |
                         +---------+-----------+
                                   |
                          +--------+---------+
                          |                  |
                     +----v-----+      +-----v-----+
                     |  Prisma  |      |   Cron    |
                     |  Client  |      |   jobs    |
                     +----+-----+      +-----+-----+
                          |                  |
                          v                  |
                   +---------------+         |
                   | PostgreSQL 16 |<--------+
                   | TZ: Baghdad   |
                   +---------------+
```

## 2. Three Portals (Audiences)

| Portal | Web route group | API path prefix | Auth |
|---|---|---|---|
| Customer | `/(customer)` | `/api/v1/...` (no prefix) | OTP via SMS, optional (guest checkout supported) |
| Merchant | `/(merchant)` | `/api/v1/merchant/...` | Phone + password, post-verification |
| Admin | `/(admin)` | `/api/v1/admin/...` | Phone + password, seeded — no public registration |

Each audience uses a **separate JWT secret** (`JWT_CUSTOMER_SECRET`, `JWT_MERCHANT_SECRET`, `JWT_ADMIN_SECRET`). A token signed for one audience cannot be replayed against another — different secret means signature fails before any claim parsing happens.

## 3. Data Flow Examples

### Guest checkout

```
Customer (web) ──── browse, add to cart (carts.session_id) ────┐
                                                               │
   POST /api/v1/orders   { phone, name, address, idempotency } │
                                                               v
                              +--------------------------------+
                              |  apps/api                      |
                              |  1. validate cart, stock, store|
                              |     subscription active        |
                              |  2. group cart_items by store  |
                              |  3. txn: create N orders +     |
                              |     order_items + payments     |
                              |     (one order per store)      |
                              +--------------------------------+
                                                               │
                          response: [{ order_number, ... }]    │
                                                               v
                          confirmation page; SMS sent (Stage 5)
```

### Merchant lifecycle

```
Register   → users(role='merchant') + merchants(verification_status='pending')
Admin verifies → merchants.verification_status='verified'
                  audit_log: 'merchant.verified'
Subscribe  → payment(payable_type='subscription') + subscriptions(status='active', expires_at=+30d)
Create store → stores(is_active=true)
Daily cron at 02:00 Asia/Baghdad → expire subscriptions whose expires_at < now()
                                  → store visibility predicate flips → store hidden from /api/v1/stores
```

### Subscription gating (storefront read path)

A store is visible to customers iff:

```sql
stores.is_active = true
AND stores.deleted_at IS NULL
AND EXISTS (
  SELECT 1 FROM subscriptions s
   WHERE s.merchant_id = stores.merchant_id
     AND s.status = 'active'
     AND s.expires_at > now()
)
```

Encapsulated in `apps/api/src/services/subscriptions/visibility.ts`. Promoted to a SQL view in Stage 6.

## 4. Tech Stack

Murad standard stack. Locked in unless documented in `docs/tech-stack-decisions.md`.

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript 5.x, strict mode | No JS files anywhere |
| Frontend | Next.js 14 App Router | Three route groups (customer/merchant/admin) |
| UI | Tailwind + custom primitives in `components/ui/` | No shadcn/Radix/MUI — full RTL control |
| Icons | lucide-react | |
| Backend | Express + TypeScript | Stage 8 hardens with rate limits, helmet, etc. |
| ORM | Prisma 5+ | Source of truth for schema |
| Database | PostgreSQL 16 (Docker, named volume) | Server TZ `Asia/Baghdad`; data stored UTC via `TIMESTAMPTZ` |
| Validation | Zod (`safeParse` only) | Schemas live in `packages/shared` |
| Auth | JWT, bcrypt | Three secrets; tokens accept header or cookie |
| Containers | Docker + docker-compose | postgres + api + web |
| Monorepo | npm workspaces | No Turborepo, no Nx |
| Locale | Arabic only, `dir="rtl"` | No i18n layer in MVP |
| Currency | IQD only | No multi-currency, no Stripe |
| Phone | `+964XXXXXXXXXX` normalized | Helper in `apps/api/src/lib/phone.ts` |

### Open per-project decisions

These are not yet picked. Each will be recorded in `docs/tech-stack-decisions.md` when chosen:

- SMS provider for OTP and order updates
- Payment gateway integrations (ZainCash, KiCard) — Stage 5
- Object storage for product images (likely S3-compatible)
- Deployment target (likely VPS + Docker)
- Monitoring / logging stack

## 5. Cross-cutting Concerns

### Phone normalization (`+9647XXXXXXXXX`)

All phone inputs are canonicalized at the API edge before persistence. Iraqi mobile range is `7XX XXX XXXX` (10 digits after the country code). Accepted inputs:

- `+9647XXXXXXXXX`
- `009647XXXXXXXXX`
- `07XXXXXXXXX` (local, 11 digits)
- `7XXXXXXXXX` (10 digits)

All canonicalized to `+9647XXXXXXXXX`. Validation: Zod regex `/^\+9647\d{9}$/`. Helper lives in `apps/api/src/lib/phone.ts` and a thin display-side mirror in `apps/web/lib/phone.ts`.

### Time

- Stored as `TIMESTAMPTZ` — Postgres normalizes to UTC internally regardless of session TZ.
- DB server TZ is `Asia/Baghdad` (display in psql; semantics are UTC).
- Application code always treats times as UTC. Web formats per request locale, defaulting to `Asia/Baghdad`.
- "UTC midnight" date storage is reserved for booking-style domain dates if introduced later (Shifaa pattern). Orders, payments, audit logs use full UTC timestamps.

### Soft delete

`deleted_at TIMESTAMPTZ NULL` on `merchants`, `stores`, `products`, `orders`.

- A Prisma extension filters `deleted_at IS NULL` by default on these models.
- Admin endpoints opt-in via `?include_deleted=true`.
- FKs into soft-delete-eligible parents use `onDelete: Restrict` to prevent accidental hard deletes.
- Hard deletion requires a manual admin script and writes an audit log.

### Audit logs

Append-only `audit_logs` table. Sensitive actions are logged: merchant verification/rejection/suspension, subscription status change, hard deletes, admin login, manual payment refund. Helper at `apps/api/src/lib/audit.ts`. Never edited, never soft-deleted.

### RTL Arabic

- Root `<html lang="ar" dir="rtl">`.
- Tailwind logical properties (`ms-`, `me-`, `ps-`, `pe-`) preferred over directional (`ml-`, `mr-`).
- All copy in Arabic; numerals use Arabic-Indic if the design calls for it (Stage 2).
- No translation pipeline, no i18n keys.

### Idempotency

`Idempotency-Key` header (UUID v4 from client) is honored on:

- `POST /api/v1/orders` (checkout)
- `POST /api/v1/merchant/subscription/renew`
- Inbound payment webhooks (idempotent on `gateway_ref_id`)

Middleware caches `(actor_id, key) → response` for 24h. Replays return the cached response. Body mismatch on the same key returns `409 CONFLICT_001`.

### Rate limiting (hardened in Stage 8)

- Public OTP send: 3/min/phone, 10/hour/phone
- Authenticated: 600/min/user
- Unauthenticated public reads: 100/min/IP

### Request lifecycle (middleware order)

Per Murad standard:

```
requestId → audit → idempotency → inFlight → timeout → security → auth → routes → errorHandler
```

`requestId` produces a ULID propagated to logs and `meta.request_id` in every response.

## 6. Monorepo Layout (summary)

```
souq/
├── apps/
│   ├── web/      Next.js 14 App Router (3 route groups, RTL Arabic)
│   └── api/      Express + Prisma + cron jobs
├── packages/
│   └── shared/   Zod schemas, error codes, DTO types
├── scripts/      Dev tooling
├── docs/         Architecture / db / api / decisions
└── docker-compose.yml
```

Full breakdown in [docs/folder-structure.md](./folder-structure.md).

## 7. Stage Map

This is the output of Stage 1 of 8. Subsequent stages are scoped against this design:

- **Stage 2** — UI primitives, tokens, RTL/Arabic styling
- **Stage 3** — Auth wiring (OTP for customers, password for merchant/admin), JWT issuance + refresh
- **Stage 4** — Catalog, cart, guest checkout
- **Stage 5** — Payment integrations (ZainCash, KiCard, COD), webhooks
- **Stage 6** — Merchant onboarding + subscription enforcement (cron, gating)
- **Stage 7** — Admin panel + audit feed
- **Stage 8** — Production hardening (rate limits, monitoring, logging, deploy)
