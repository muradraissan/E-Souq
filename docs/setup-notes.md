# Souq — Setup Notes

Operational notes that don't belong in the architecture/schema/api/folder docs but a new developer needs the first day.

## First-time database setup

The standard path is `prisma migrate dev`, which requires a running PostgreSQL — usually the docker-compose `postgres` service.

```bash
docker compose up -d postgres
npm run db:migrate -w @souq/api
npm run db:seed -w @souq/api
```

This applies both migrations in order:

1. `20260502120000_init` — Prisma-generated DDL for all tables, enums, indexes, and FKs from `prisma/schema.prisma`.
2. `20260502_constraints` — hand-written follow-up that adds what Prisma cannot model (see `/docs/db-schema.md` §11):
   - `pg_trgm` extension + GIN trigram index on products for Arabic-tolerant search
   - `payments_payable_xor` CHECK — exactly one of `order_id` / `subscription_id` is set, matching `payable_type`
   - `carts_owner_present` CHECK — a cart belongs to either a logged-in user or a guest session
   - `orders_identifier_present` CHECK — an order is owned by either a customer account or a guest phone

The init folder uses a longer `YYYYMMDDHHMMSS_init` timestamp; the constraints folder is just `YYYYMMDD_constraints`. ASCII `'1' < '_'` so init sorts first, which is the order Prisma applies them.

### Workaround used in Stage 2.1: Docker daemon was offline

The init migration was generated with `prisma migrate diff` instead of `prisma migrate dev` because Docker wasn't reachable on the dev machine when the migration was created:

```bash
cd apps/api
npx prisma migrate diff \
  --from-empty \
  --to-schema-datamodel prisma/schema.prisma \
  --script \
  > prisma/migrations/20260502120000_init/migration.sql
```

The output is a deterministic SQL script identical to what `migrate dev` would have produced; nothing about the schema is workaround-specific. The first developer to boot Postgres just needs to run `npm run db:migrate -w @souq/api` once and Prisma will pick up both migration folders, mark them applied in `_prisma_migrations`, and create the schema.

If you're starting from scratch and Postgres is up, ignore this note — `migrate dev` is the canonical path.

## OTP in development

`DEMO_MODE=true` (default in `.env.example`) makes the API return the OTP code in the response body of `POST /api/v1/auth/customer/otp/send` and prints it to the API log. The web's OTP page surfaces it in a toast and inline. Production must set `DEMO_MODE=false` — the env validator will exit on boot if `NODE_ENV=production` and `DEMO_MODE=true`.

Rate limits: 3/min/phone and 10/hour/phone, in-memory. They reset on API restart, which is fine for dev. Stage 8 will swap the bucket store for Redis.

## Seeded admin

`npm run db:seed -w @souq/api` creates one admin user idempotent on phone:

| Phone | Password |
|---|---|
| `+9647700000000` | `Admin123!` |

Override via `SEED_ADMIN_PHONE` and `SEED_ADMIN_PASSWORD` in `.env`.

## Two seed scripts: `db:seed` vs `db:seed-dev`

Both scripts are idempotent (re-runs don't duplicate rows). They differ in scope:

| Script | What it does | Safe in production? |
|---|---|---|
| `npm run db:seed -w @souq/api` | Admin user + standard subscription plan + 5 categories. Nothing else. | **Yes** — this is the production seed; Prisma's `prisma db seed` hook also runs it. |
| `npm run db:seed-dev -w @souq/api` | Runs `db:seed` first, then adds 7 fixture merchants (4 active, 1 expired sub, 1 pending, 1 suspended), 5 stores, ~55 products across all 5 categories, and 3 OTP-only customers. | **No** — fails fast with exit code 1 if `NODE_ENV=production`. |

The dev seed is for local Stage 4+ work where you need realistic data to render and click around. The production seed is the bare minimum so the platform boots and an admin can log in.

### Layout

`prisma/seed.ts` exports `seedProductionData(prisma)` and only runs as a script when invoked directly (uses `process.argv[1] === fileURLToPath(import.meta.url)` as the guard). `prisma/seed-dev.ts` imports that function, runs it, then layers on the dev fixtures. Categories or plans you add to the production seed are picked up by the dev seed automatically — no duplication to maintain.

### Dev seed credentials

Same admin as `db:seed` (`+9647700000000` / `Admin123!`), plus:

| Role | Phones | Password |
|---|---|---|
| Merchants (active subscription) | `+9647700000001` … `+9647700000004` | `Test123!` |
| Merchant (expired 7 days ago) | `+9647700000005` | `Test123!` |
| Merchant (pending verification) | `+9647700000006` | `Test123!` (login is rejected — `MERCHANT_001`) |
| Merchant (suspended) | `+9647700000007` | `Test123!` (login is rejected — `is_active=false`) |
| Customers (OTP-only) | `+9647710000001` … `+9647710000003` | n/a — DEMO_MODE returns the OTP code in the API response |

### Determinism

Product slugs are SHA-256 of `(storeSlug, productName)` truncated to 14 hex chars, so they survive re-seeding without piling up rows. Prices, stock, and `is_active` are all derived deterministically from the product name's hash too, so two developers running the dev seed see identical fixtures.

The picsum URLs are seeded off the actual `product.id` (Prisma-generated UUID, written once on first create), so images are stable across reseeds for the same product but different across DBs.

### Sample output

```
→ Running production seed first (admin + plan + categories)...
• admin user exists: +9647700000000
• standard subscription plan exists

→ Seeding dev fixtures...

════════════════════════════════════════════════════════════════
  Souq dev seed complete
════════════════════════════════════════════════════════════════

Admin
  phone:    +9647700000000
  password: Admin123!
  → http://localhost:3000/admin/login

Merchants (password for all: Test123!)
  +9647700000001  متجر الأمين                    اشتراك نشط (٣٠ يوم متبقية)
  +9647700000002  بيت العطور                     اشتراك نشط (٣٠ يوم متبقية)
  +9647700000003  إلكترونيات بغداد                اشتراك نشط (٣٠ يوم متبقية)
  +9647700000004  أزياء النور                    اشتراك نشط (٣٠ يوم متبقية)
  +9647700000005  مطبخ الست أم محمد               اشتراك منتهي (انتهى منذ ٧ أيام)
  +9647700000006  نشاط بانتظار التحقق             بانتظار التحقق — لا يستطيع الدخول
  +9647700000007  متجر معلَّق                    حساب معلَّق — لا يستطيع الدخول
  → http://localhost:3000/merchant/login

Customers (OTP-only — DEMO_MODE returns code in API response)
  +9647710000001
  +9647710000002
  +9647710000003
  → http://localhost:3000/auth/otp

Products created/updated: 55

Sample storefront URLs (Stage 4):
  http://localhost:3000/store/al-amin
  http://localhost:3000/store/beit-otoor
  http://localhost:3000/store/baghdad-electronics
  http://localhost:3000/store/azya-noor
  http://localhost:3000/store/matbakh-um-mohammed  ← expired sub (hidden from /stores list)
```

## Tests

API unit tests run with vitest; no live database required for the OTP service tests:

```bash
npm run test -w @souq/api
```

The OTP role-enforcement tests (`apps/api/src/__tests__/auth-otp.test.ts`) mock the prisma client and the OTP store. They cover:

- merchant phone trying OTP login → `AUTH_004`
- admin phone trying OTP login → `AUTH_004`
- new phone OTP → user created with `role='customer'`
- existing customer phone OTP → reused, no second create
- OTP verification failure → `AUTH_006` propagated, prisma never queried
