// Resolves a canonical phone + OTP code into the customer User row.
// Enforces:
//  - The OTP itself must be valid (delegated to lib/otp.ts; throws AUTH_006).
//  - If a user already exists for the phone, their role MUST be `customer`.
//    Otherwise we throw AUTH_004 with a message that points the caller at
//    the merchant login flow. This prevents a merchant or admin from being
//    logged in with a customer-aud token via the OTP path.
//  - If no user exists, create one with role='customer'. Never any other role.

import type { PrismaClient, User } from "@prisma/client";
import { AppError } from "../../lib/errors.js";
import { verifyOtp } from "../../lib/otp.js";

export interface ResolveCustomerForOtpDeps {
  prisma: Pick<PrismaClient, "user">;
  /** Override for tests; defaults to the real OTP store. */
  verifyOtp?: (phone: string, code: string) => void;
}

/**
 * Verifies the OTP code, then finds-or-creates the corresponding customer User.
 *
 * Throws:
 *   - AUTH_006 — OTP invalid/expired (from verifyOtp)
 *   - AUTH_004 — phone is registered as merchant or admin
 */
export async function resolveCustomerForOtp(
  phone: string,
  code: string,
  deps: ResolveCustomerForOtpDeps,
): Promise<{ user: User; created: boolean }> {
  (deps.verifyOtp ?? verifyOtp)(phone, code);

  const existing = await deps.prisma.user.findUnique({ where: { phone } });
  if (existing) {
    if (existing.role !== "customer") {
      throw new AppError(
        "AUTH_004",
        "هذا الرقم مسجل كتاجر — استخدم تسجيل دخول التاجر",
      );
    }
    return { user: existing, created: false };
  }

  const created = await deps.prisma.user.create({
    data: {
      phone,
      role: "customer",
    },
  });
  return { user: created, created: true };
}
