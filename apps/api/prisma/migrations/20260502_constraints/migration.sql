-- Hand-written follow-up to the Prisma-generated init migration.
-- Documents: /docs/db-schema.md §11
--
-- Adds items Prisma cannot model natively:
--   1. pg_trgm extension + GIN trigram index for Arabic-tolerant product search
--   2. payments_payable_xor   — exactly one of order_id / subscription_id is set
--      and matches payable_type
--   3. carts_owner_present    — a cart belongs to either a logged-in user or
--      a guest session
--   4. orders_identifier_present — an order is owned by either a customer
--      account or a guest phone

-- 1. Trigram extension + product search index ---------------------------------

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "products_search_trgm"
  ON "products"
  USING GIN (
    (LOWER("name") || ' ' || COALESCE(LOWER("description"), '')) gin_trgm_ops
  )
  WHERE "deleted_at" IS NULL;

-- 2. Polymorphic payment integrity --------------------------------------------

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_payable_xor" CHECK (
    (
      "payable_type" = 'order'
      AND "order_id" IS NOT NULL
      AND "subscription_id" IS NULL
    )
    OR (
      "payable_type" = 'subscription'
      AND "subscription_id" IS NOT NULL
      AND "order_id" IS NULL
    )
  );

-- 3. Cart owner presence ------------------------------------------------------

ALTER TABLE "carts"
  ADD CONSTRAINT "carts_owner_present" CHECK (
    "user_id" IS NOT NULL OR "session_id" IS NOT NULL
  );

-- 4. Order identifier presence ------------------------------------------------

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_identifier_present" CHECK (
    "user_id" IS NOT NULL OR "guest_phone" IS NOT NULL
  );
