// Mirrors of Prisma enums. Kept in sync manually.
// packages/shared cannot import from @prisma/client (browser-incompatible).

export const UserRole = {
  customer: "customer",
  merchant: "merchant",
  admin: "admin",
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const VerificationStatus = {
  pending: "pending",
  verified: "verified",
  rejected: "rejected",
} as const;
export type VerificationStatus = (typeof VerificationStatus)[keyof typeof VerificationStatus];

export const OrderStatus = {
  pending: "pending",
  confirmed: "confirmed",
  preparing: "preparing",
  shipped: "shipped",
  delivered: "delivered",
  cancelled: "cancelled",
  refunded: "refunded",
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const PaymentMethod = {
  cash_on_delivery: "cash_on_delivery",
  zaincash: "zaincash",
  kicard: "kicard",
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const PaymentStatus = {
  pending: "pending",
  paid: "paid",
  failed: "failed",
  refunded: "refunded",
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const SubscriptionStatus = {
  trial: "trial",
  active: "active",
  past_due: "past_due",
  expired: "expired",
  cancelled: "cancelled",
} as const;
export type SubscriptionStatus = (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];

export const PayableType = {
  order: "order",
  subscription: "subscription",
} as const;
export type PayableType = (typeof PayableType)[keyof typeof PayableType];

export const PaymentGateway = {
  cash_on_delivery: "cash_on_delivery",
  zaincash: "zaincash",
  kicard: "kicard",
  manual: "manual",
} as const;
export type PaymentGateway = (typeof PaymentGateway)[keyof typeof PaymentGateway];

export const Audience = {
  customer: "customer",
  merchant: "merchant",
  admin: "admin",
} as const;
export type Audience = (typeof Audience)[keyof typeof Audience];
