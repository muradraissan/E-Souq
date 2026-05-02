# Souq — Database Schema

PostgreSQL 16. Source of truth: `apps/api/prisma/schema.prisma`. SQL DDL is generated via `prisma migrate`; the appendix here documents what Prisma cannot model on its own (CHECK constraints, expression indexes, extensions).

## 1. Entity Map

```
                        users (1)
                          │
       ┌──────────────────┴──────────────────┐
       │ role='merchant'                     │ role='customer' / 'admin'
       v                                     │
   merchants (1) ──── (1) stores (1)         │
       │                  │                  │
       │                  ├── (1:N) products (N:1) categories
       │                  │
       │                  └── (1:N) orders (N:1) stores
       │                              │
       │                              ├── (1:N) order_items
       │                              └── (1:N) payments
       │                                          ▲
       │                                          │ payable_type='order'
       │                                          │
       └─ (1:N) subscriptions (N:1) subscription_plans
                       │                          │
                       └── (1:N) payments ────────┘
                                  payable_type='subscription'

   carts (N:1) users  (or guest via session_id)
   carts (1:N) cart_items (N:1) products

   audit_logs   actor_user_id → users   target via (target_type, target_id) without FK
```

## 2. Cardinality Reference

| Relation | Type | Notes |
|---|---|---|
| users → merchants | 1:1 | `merchants.user_id UNIQUE` |
| merchants → stores | 1:1 (MVP) | `stores.merchant_id UNIQUE` — drop unique to allow multi-store later |
| stores → products | 1:N | |
| categories → products | 1:N | flat list, no nesting in MVP |
| users → carts | 1:N (effectively 1:1 active) | one open cart enforced by app, not DB |
| carts → cart_items | 1:N | unique `(cart_id, product_id)` to keep one row per product |
| stores → orders | 1:N | each order belongs to ONE store |
| orders → order_items | 1:N | |
| orders → payments | 1:N | retries, refunds |
| merchants → subscriptions | 1:N | history of all periods (renewals are new rows, not updates) |
| subscription_plans → subscriptions | 1:N | |
| subscriptions → payments | 1:N | |

## 3. Prisma Schema

`apps/api/prisma/schema.prisma`:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ============================================================
// USERS / AUTH
// ============================================================

enum UserRole {
  customer
  merchant
  admin
}

model User {
  id           String    @id @default(uuid()) @db.Uuid
  phone        String    @unique @db.VarChar(16)            // +9647XXXXXXXXX
  email        String?   @unique @db.VarChar(255)
  passwordHash String?   @map("password_hash")              // null for OTP-only customers
  fullName     String?   @map("full_name") @db.VarChar(120)
  role         UserRole  @default(customer)
  isActive     Boolean   @default(true) @map("is_active")
  lastLoginAt  DateTime? @map("last_login_at") @db.Timestamptz
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt    DateTime  @updatedAt @map("updated_at") @db.Timestamptz

  merchant   Merchant?
  carts      Cart[]
  orders     Order[]
  auditLogs  AuditLog[]

  @@index([role, isActive])
  @@map("users")
}

// ============================================================
// MERCHANT / STORE
// ============================================================

enum VerificationStatus {
  pending
  verified
  rejected
}

model Merchant {
  id                  String             @id @default(uuid()) @db.Uuid
  userId              String             @unique @map("user_id") @db.Uuid
  businessName        String             @map("business_name") @db.VarChar(180)
  businessPhone       String?            @map("business_phone") @db.VarChar(16)
  businessAddress     String?            @map("business_address")
  nationalIdNumber    String?            @map("national_id_number") @db.VarChar(40)
  verificationStatus  VerificationStatus @default(pending) @map("verification_status")
  verifiedAt          DateTime?          @map("verified_at") @db.Timestamptz
  verifiedByUserId    String?            @map("verified_by_user_id") @db.Uuid
  rejectionReason     String?            @map("rejection_reason")
  createdAt           DateTime           @default(now()) @map("created_at") @db.Timestamptz
  updatedAt           DateTime           @updatedAt @map("updated_at") @db.Timestamptz
  deletedAt           DateTime?          @map("deleted_at") @db.Timestamptz

  user           User           @relation(fields: [userId], references: [id], onDelete: Restrict)
  store          Store?
  products       Product[]
  subscriptions  Subscription[]

  @@index([verificationStatus])
  @@index([deletedAt])
  @@map("merchants")
}

model Store {
  id          String    @id @default(uuid()) @db.Uuid
  merchantId  String    @unique @map("merchant_id") @db.Uuid
  slug        String    @unique @db.VarChar(80)
  name        String    @db.VarChar(180)
  description String?
  logoUrl     String?   @map("logo_url")
  bannerUrl   String?   @map("banner_url")
  isActive    Boolean   @default(true) @map("is_active")
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime  @updatedAt @map("updated_at") @db.Timestamptz
  deletedAt   DateTime? @map("deleted_at") @db.Timestamptz

  merchant  Merchant  @relation(fields: [merchantId], references: [id], onDelete: Restrict)
  products  Product[]
  orders    Order[]

  @@index([isActive])
  @@index([deletedAt])
  @@map("stores")
}

// ============================================================
// CATALOG
// ============================================================

model Category {
  id        String   @id @default(uuid()) @db.Uuid
  slug      String   @unique @db.VarChar(80)
  name      String   @db.VarChar(120)
  iconUrl   String?  @map("icon_url")
  sortOrder Int      @default(0) @map("sort_order")
  isActive  Boolean  @default(true) @map("is_active")
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz

  products Product[]

  @@index([isActive, sortOrder])
  @@map("categories")
}

model Product {
  id              String    @id @default(uuid()) @db.Uuid
  storeId         String    @map("store_id") @db.Uuid
  merchantId      String    @map("merchant_id") @db.Uuid          // denormalized for fast merchant queries
  categoryId      String    @map("category_id") @db.Uuid
  name            String    @db.VarChar(220)
  slug            String    @db.VarChar(220)
  description     String?
  price           Decimal   @db.Decimal(12, 2)                    // IQD
  compareAtPrice  Decimal?  @map("compare_at_price") @db.Decimal(12, 2)
  stock           Int       @default(0)
  images          String[]  @default([])
  isActive        Boolean   @default(true) @map("is_active")
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime  @updatedAt @map("updated_at") @db.Timestamptz
  deletedAt       DateTime? @map("deleted_at") @db.Timestamptz

  store       Store       @relation(fields: [storeId], references: [id], onDelete: Restrict)
  merchant    Merchant    @relation(fields: [merchantId], references: [id], onDelete: Restrict)
  category    Category    @relation(fields: [categoryId], references: [id], onDelete: Restrict)
  cartItems   CartItem[]
  orderItems  OrderItem[]

  @@unique([storeId, slug])
  @@index([storeId, isActive, createdAt(sort: Desc)])
  @@index([categoryId, isActive])
  @@index([merchantId])
  @@index([deletedAt])
  @@map("products")
}

// ============================================================
// CART
// ============================================================

model Cart {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String?  @map("user_id") @db.Uuid
  sessionId String?  @map("session_id") @db.VarChar(80)
  expiresAt DateTime @default(dbgenerated("(now() + interval '30 days')")) @map("expires_at") @db.Timestamptz
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz

  user   User?      @relation(fields: [userId], references: [id], onDelete: Cascade)
  items  CartItem[]

  @@index([userId])
  @@index([sessionId])
  @@index([expiresAt])
  @@map("carts")
  // CHECK in raw migration: (user_id IS NOT NULL OR session_id IS NOT NULL)
}

model CartItem {
  id          String   @id @default(uuid()) @db.Uuid
  cartId      String   @map("cart_id") @db.Uuid
  productId   String   @map("product_id") @db.Uuid
  quantity    Int      @default(1)
  priceAtAdd  Decimal  @map("price_at_add") @db.Decimal(12, 2)
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz

  cart     Cart     @relation(fields: [cartId], references: [id], onDelete: Cascade)
  product  Product  @relation(fields: [productId], references: [id], onDelete: Restrict)

  @@unique([cartId, productId])
  @@index([productId])
  @@map("cart_items")
}

// ============================================================
// ORDERS
// ============================================================

enum OrderStatus {
  pending
  confirmed
  preparing
  shipped
  delivered
  cancelled
  refunded
}

enum PaymentMethod {
  cash_on_delivery
  zaincash
  kicard
}

enum PaymentStatus {
  pending
  paid
  failed
  refunded
}

model Order {
  id                String        @id @default(uuid()) @db.Uuid
  orderNumber       String        @unique @map("order_number") @db.VarChar(24)  // SOUQ-2026-000123
  storeId           String        @map("store_id") @db.Uuid
  userId            String?       @map("user_id") @db.Uuid
  guestPhone        String?       @map("guest_phone") @db.VarChar(16)
  guestName         String?       @map("guest_name") @db.VarChar(120)
  status            OrderStatus   @default(pending)
  paymentMethod     PaymentMethod @map("payment_method")
  paymentStatus     PaymentStatus @default(pending) @map("payment_status")
  subtotal          Decimal       @db.Decimal(12, 2)
  shippingFee       Decimal       @default(0) @map("shipping_fee") @db.Decimal(12, 2)
  total             Decimal       @db.Decimal(12, 2)
  shippingAddress   Json          @map("shipping_address")          // { city, district, street, building, landmark, notes }
  notesToMerchant   String?       @map("notes_to_merchant")
  cancelledReason   String?       @map("cancelled_reason")
  placedAt          DateTime      @default(now()) @map("placed_at") @db.Timestamptz
  confirmedAt       DateTime?     @map("confirmed_at") @db.Timestamptz
  shippedAt         DateTime?     @map("shipped_at") @db.Timestamptz
  deliveredAt       DateTime?     @map("delivered_at") @db.Timestamptz
  cancelledAt       DateTime?     @map("cancelled_at") @db.Timestamptz
  createdAt         DateTime      @default(now()) @map("created_at") @db.Timestamptz
  updatedAt         DateTime      @updatedAt @map("updated_at") @db.Timestamptz
  deletedAt         DateTime?     @map("deleted_at") @db.Timestamptz

  store     Store        @relation(fields: [storeId], references: [id], onDelete: Restrict)
  user      User?        @relation(fields: [userId], references: [id], onDelete: SetNull)
  items     OrderItem[]
  payments  Payment[]

  @@index([storeId, status, createdAt(sort: Desc)])
  @@index([userId])
  @@index([guestPhone])
  @@index([status, createdAt(sort: Desc)])
  @@index([deletedAt])
  @@map("orders")
  // CHECK in raw migration: (user_id IS NOT NULL OR guest_phone IS NOT NULL)
}

model OrderItem {
  id                    String   @id @default(uuid()) @db.Uuid
  orderId               String   @map("order_id") @db.Uuid
  productId             String?  @map("product_id") @db.Uuid             // nullable: product may be deleted later
  productNameSnapshot   String   @map("product_name_snapshot") @db.VarChar(220)
  productImageSnapshot  String?  @map("product_image_snapshot")
  unitPrice             Decimal  @map("unit_price") @db.Decimal(12, 2)
  quantity              Int
  totalPrice            Decimal  @map("total_price") @db.Decimal(12, 2)
  createdAt             DateTime @default(now()) @map("created_at") @db.Timestamptz

  order    Order    @relation(fields: [orderId], references: [id], onDelete: Cascade)
  product  Product? @relation(fields: [productId], references: [id], onDelete: SetNull)

  @@index([orderId])
  @@index([productId])
  @@map("order_items")
}

// ============================================================
// SUBSCRIPTIONS
// ============================================================

enum SubscriptionStatus {
  trial
  active
  past_due
  expired
  cancelled
}

model SubscriptionPlan {
  id              String   @id @default(uuid()) @db.Uuid
  code            String   @unique @db.VarChar(40)                       // 'standard'
  name            String   @db.VarChar(120)
  description     String?
  priceMonthly    Decimal  @map("price_monthly") @db.Decimal(12, 2)
  billingInterval String   @default("monthly") @map("billing_interval") @db.VarChar(20)
  features        Json     @default("{}")                                // { max_products, max_orders, ... }
  isActive        Boolean  @default(true) @map("is_active")
  createdAt       DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime @updatedAt @map("updated_at") @db.Timestamptz

  subscriptions Subscription[]

  @@map("subscription_plans")
}

model Subscription {
  id          String             @id @default(uuid()) @db.Uuid
  merchantId  String             @map("merchant_id") @db.Uuid
  planId      String             @map("plan_id") @db.Uuid
  status      SubscriptionStatus @default(trial)
  startsAt    DateTime           @map("starts_at") @db.Timestamptz
  expiresAt   DateTime           @map("expires_at") @db.Timestamptz
  autoRenew   Boolean            @default(false) @map("auto_renew")
  createdAt   DateTime           @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime           @updatedAt @map("updated_at") @db.Timestamptz

  merchant  Merchant         @relation(fields: [merchantId], references: [id], onDelete: Restrict)
  plan      SubscriptionPlan @relation(fields: [planId], references: [id], onDelete: Restrict)
  payments  Payment[]

  @@index([merchantId, status])
  @@index([status, expiresAt])
  @@index([expiresAt])
  @@map("subscriptions")
}

// ============================================================
// PAYMENTS  (polymorphic: order | subscription)
// ============================================================

enum PayableType {
  order
  subscription
}

enum PaymentGateway {
  cash_on_delivery
  zaincash
  kicard
  manual
}

model Payment {
  id              String         @id @default(uuid()) @db.Uuid
  payableType     PayableType    @map("payable_type")
  orderId         String?        @map("order_id") @db.Uuid
  subscriptionId  String?        @map("subscription_id") @db.Uuid
  amount          Decimal        @db.Decimal(12, 2)
  currency        String         @default("IQD") @db.VarChar(3)
  gateway         PaymentGateway
  gatewayRefId    String?        @map("gateway_ref_id") @db.VarChar(120)
  gatewayResponse Json?          @map("gateway_response")
  status          PaymentStatus  @default(pending)
  paidAt          DateTime?      @map("paid_at") @db.Timestamptz
  createdAt       DateTime       @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime       @updatedAt @map("updated_at") @db.Timestamptz

  order         Order?        @relation(fields: [orderId], references: [id], onDelete: Restrict)
  subscription  Subscription? @relation(fields: [subscriptionId], references: [id], onDelete: Restrict)

  @@index([orderId])
  @@index([subscriptionId])
  @@index([gatewayRefId])
  @@index([status, createdAt])
  @@map("payments")
  // CHECK in raw migration:
  //   (payable_type='order'        AND order_id IS NOT NULL        AND subscription_id IS NULL)
  //   OR (payable_type='subscription' AND subscription_id IS NOT NULL AND order_id IS NULL)
}

// ============================================================
// AUDIT LOG
// ============================================================

model AuditLog {
  id           String   @id @default(uuid()) @db.Uuid
  actorUserId  String?  @map("actor_user_id") @db.Uuid
  actorRole    String?  @map("actor_role") @db.VarChar(20)
  action       String   @db.VarChar(80)                             // 'merchant.verified', 'subscription.expired'
  targetType   String?  @map("target_type") @db.VarChar(40)
  targetId     String?  @map("target_id") @db.VarChar(40)
  metadata     Json     @default("{}")
  ipAddress    String?  @map("ip_address") @db.VarChar(45)
  userAgent    String?  @map("user_agent")
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz

  actor User? @relation(fields: [actorUserId], references: [id], onDelete: SetNull)

  @@index([actorUserId])
  @@index([targetType, targetId])
  @@index([action, createdAt(sort: Desc)])
  @@map("audit_logs")
}
```

## 4. Index Summary

Beyond the `@@index` declarations:

| Table | Index | Purpose |
|---|---|---|
| `users` | `phone` (unique) | login lookup, OTP routing |
| `users` | `email` (unique partial WHERE NOT NULL) | secondary login |
| `users` | `(role, is_active)` | admin filtering |
| `merchants` | `user_id` (unique) | 1:1 link |
| `merchants` | `verification_status` | admin verification queue |
| `stores` | `slug` (unique) | public store URL |
| `stores` | `merchant_id` (unique) | enforces 1:1 |
| `products` | `(store_id, is_active, created_at desc)` | merchant + storefront product list |
| `products` | `(category_id, is_active)` | catalog by category |
| `products` | GIN trigram on `name + description` | Arabic search — see §5 |
| `orders` | `order_number` (unique) | guest tracking lookup |
| `orders` | `(store_id, status, created_at desc)` | merchant order list |
| `orders` | `(status, created_at desc)` | admin order list |
| `orders` | `guest_phone` | guest tracking |
| `subscriptions` | `(status, expires_at)` | daily expiry cron |
| `subscriptions` | `merchant_id, status` | "is merchant subscribed?" |
| `payments` | `gateway_ref_id` | gateway webhook lookup |
| `audit_logs` | `(action, created_at desc)` | admin audit feed |

## 5. Search (Products) — `pg_trgm`

Postgres' Arabic FTS dictionaries are weak. Use `pg_trgm` with a GIN index for typo-tolerant substring search across name + description:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX products_search_trgm
  ON products
  USING GIN ((LOWER(name) || ' ' || COALESCE(LOWER(description), '')) gin_trgm_ops)
  WHERE deleted_at IS NULL;
```

Added in a hand-written Prisma migration since Prisma doesn't model expression indexes natively. Query side uses `name ILIKE '%term%'` or `similarity()` ranking; the GIN-trigram index supports both.

## 6. Soft Delete Strategy

`deleted_at TIMESTAMPTZ NULL` on `merchants`, `stores`, `products`, `orders`.

- Prisma extension at `apps/api/src/middleware/softDelete.ts` injects `deleted_at IS NULL` into `findMany` / `findFirst` / `findUnique` for these models.
- Admin endpoints can opt out with a flag on the service call (translates to `?include_deleted=true`).
- FKs into soft-delete-eligible parents use `onDelete: Restrict`. Deletion is a status flip, not a row removal — referential integrity is preserved by design.
- Order `OrderItem.product` uses `onDelete: SetNull` so historical orders survive product hard-deletion, with `productNameSnapshot` / `productImageSnapshot` carrying display data.

## 7. Polymorphic Payments

`payments.payable_type` enum + nullable `order_id` / `subscription_id` columns. CHECK enforces exactly one is set, matching the type:

```sql
ALTER TABLE payments ADD CONSTRAINT payments_payable_xor CHECK (
  (payable_type = 'order'        AND order_id IS NOT NULL AND subscription_id IS NULL)
  OR
  (payable_type = 'subscription' AND subscription_id IS NOT NULL AND order_id IS NULL)
);
```

Single payment ledger across both domains, real foreign keys, queryable per-side. Avoids the untyped polymorphic FK anti-pattern.

## 8. Subscription Expiry Logic

Visibility predicate (used by storefront and `services/subscriptions/visibility.ts`):

```sql
SELECT EXISTS (
  SELECT 1
    FROM subscriptions s
   WHERE s.merchant_id = $1
     AND s.status = 'active'
     AND s.expires_at > now()
);
```

Daily expiry cron at 02:00 Asia/Baghdad (`apps/api/src/jobs/subscription-expiry.ts`):

```sql
UPDATE subscriptions
   SET status = 'expired', updated_at = now()
 WHERE status = 'active'
   AND expires_at < now();
```

Renewal **inserts a new subscription row** rather than extending the existing one. This keeps a clean billing history and means each row maps 1:1 to a payment cycle:

```
new.starts_at  = previous.expires_at
new.expires_at = previous.expires_at + 30 days
new.status     = 'active' once payment succeeds
```

A `v_active_stores` SQL view will be added in Stage 6 to encapsulate the visibility predicate for storefront queries.

## 9. Guest Checkout Representation

Guest order:

- `user_id IS NULL`
- `guest_phone IS NOT NULL`  (canonical `+9647XXXXXXXXX`)
- `guest_name IS NOT NULL`

Enforced by CHECK `(user_id IS NOT NULL OR guest_phone IS NOT NULL)`. Tracking lookup is `(guest_phone, order_number)` — uses both to prevent enumeration of others' orders by guessing order numbers.

If a guest later registers with the same phone, an admin-only "claim past orders" path can backfill `user_id` on `orders WHERE guest_phone = ? AND user_id IS NULL`. Not part of MVP.

## 10. Future Extensions

Where each future feature plugs in without schema rewrites.

### Reviews

```prisma
model ProductReview {
  id           String   @id @default(uuid()) @db.Uuid
  productId    String   @db.Uuid
  orderId      String   @db.Uuid          // proves a real purchase
  userId       String   @db.Uuid
  rating       Int                         // 1..5
  body         String?
  isPublished  Boolean  @default(true)
  createdAt    DateTime @default(now()) @db.Timestamptz
  // FKs to products, orders, users
}
```

Plug points: foreign keys to existing tables. Aggregate `rating_avg` / `rating_count` cached on `products` later.

### Coupons

```prisma
model Coupon {
  id              String       @id @default(uuid()) @db.Uuid
  code            String       @unique
  storeId         String?      // null = platform-wide
  discountType    DiscountType // percent | fixed
  discountValue   Decimal
  minOrderAmount  Decimal?
  validFrom       DateTime
  validTo         DateTime
  usageLimit      Int?
  usedCount       Int @default(0)
  isActive        Boolean @default(true)
}

model CouponRedemption {
  // userId, orderId, couponId, redeemedAt
}
```

Plug point on `orders`: add `couponId String?` + `discountAmount Decimal @default(0)`. Zero schema change today — keep the additive shape in mind so totals math has room.

### Multi-tier subscription plans

Already supported. Add new rows to `subscription_plans` with new `code`, `priceMonthly`, and `features` JSONB. Application enforces feature gates by reading `features` (e.g. `{ "max_products": 50, "featured_placement": true }`).

## 11. SQL DDL Reference

Generated, never hand-authored. Run:

```bash
npm run db:migrate -- --name init    # apps/api
```

This produces the full DDL inside `apps/api/prisma/migrations/<ts>_init/migration.sql` with `@db` and `@map` mappings already applied.

A second migration (`<ts>_constraints_and_indexes`) is hand-written for items Prisma cannot model:

- `CREATE EXTENSION IF NOT EXISTS pg_trgm;`
- `products_search_trgm` GIN expression index (§5)
- `payments_payable_xor` CHECK (§7)
- `carts_owner_present` CHECK: `(user_id IS NOT NULL OR session_id IS NOT NULL)`
- `orders_identifier_present` CHECK: `(user_id IS NOT NULL OR guest_phone IS NOT NULL)`
- `orders_status_dates` CHECK: each status timestamp NULL when status hasn't reached that step (optional, deferred to Stage 4 if it slows iteration)
