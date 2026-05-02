// Reusable Prisma `where` fragment that captures the customer-facing
// "is this store / product visible?" predicate from /docs/architecture.md §3.
//
//   visible IFF
//     store.is_active = true
//     AND store.deleted_at IS NULL
//     AND merchant.deleted_at IS NULL
//     AND merchant_user.is_active = true
//     AND EXISTS (subscription where merchant_id = store.merchant_id
//                                 AND status='active'
//                                 AND expires_at > now())
//
// One source of truth so listing, slug lookup, product detail, and the
// cart "store still active?" guard all agree.

import type { Prisma } from "@prisma/client";

export function visibleStoreWhere(): Prisma.StoreWhereInput {
  return {
    isActive: true,
    deletedAt: null,
    merchant: {
      is: {
        deletedAt: null,
        verificationStatus: "verified",
        user: { isActive: true },
        subscriptions: {
          some: {
            status: "active",
            expiresAt: { gt: new Date() },
          },
        },
      },
    },
  };
}

export function visibleProductWhere(): Prisma.ProductWhereInput {
  return {
    isActive: true,
    deletedAt: null,
    store: { is: visibleStoreWhere() },
  };
}
