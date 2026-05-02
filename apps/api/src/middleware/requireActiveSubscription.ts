// Apply AFTER requireMerchant on routes that mutate store/product state.
// Reads merchant_id from the access token's `data` claim (issued at merchant
// login) so we don't have to look up the merchant row again here.
//
// The DB query covers both "no subscription ever" and "expired subscription"
// in a single round-trip — `findFirst` with status='active' AND expires_at > now()
// returns null for both cases, which we surface as SUBSCRIPTION_001.

import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";

export async function requireActiveSubscription(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");

    const sub = await prisma.subscription.findFirst({
      where: {
        merchantId,
        status: "active",
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!sub) throw new AppError("SUBSCRIPTION_001");

    next();
  } catch (err) {
    next(err);
  }
}
