// Subscription endpoints for the merchant — read summary and initiate renewal.
// Both are exempt from the subscription gate; the merchant has to be able to
// see their status and pay specifically when their subscription is missing
// or expired.

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { ok } from "../../lib/respond.js";
import { requireMerchant } from "../../middleware/auth.js";
import { idempotency } from "../../middleware/idempotency.js";
import { initiateSubscription } from "../../services/merchant/subscription.service.js";
import { isGatewayName } from "../../services/payments/index.js";

export const merchantSubscriptionRouter = Router();

merchantSubscriptionRouter.use(requireMerchant);

const RenewBodySchema = z.object({
  payment_method: z.string().refine(isGatewayName, { message: "طريقة دفع غير مدعومة للاشتراك" }),
});

merchantSubscriptionRouter.get("/", async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");

    // Pick the "most relevant" subscription:
    //   - prefer an active one with the latest expiry
    //   - else the most recently created row of any status
    //   - else null
    const active = await prisma.subscription.findFirst({
      where: {
        merchantId,
        status: "active",
        expiresAt: { gt: new Date() },
      },
      orderBy: { expiresAt: "desc" },
      include: { plan: true },
    });
    const sub =
      active ??
      (await prisma.subscription.findFirst({
        where: { merchantId },
        orderBy: { createdAt: "desc" },
        include: { plan: true },
      }));

    if (!sub) {
      ok(req, res, { subscription: null });
      return;
    }

    const now = Date.now();
    const expiresAt = sub.expiresAt.getTime();
    const daysRemaining = Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)));
    // Effective status — even if the row says 'active', once expires_at < now()
    // we treat it as expired until the cron flips it.
    const effectiveStatus = sub.status === "active" && expiresAt < now ? "expired" : sub.status;

    ok(req, res, {
      subscription: {
        id: sub.id,
        status: effectiveStatus,
        starts_at: sub.startsAt.toISOString(),
        expires_at: sub.expiresAt.toISOString(),
        days_remaining: daysRemaining,
        auto_renew: sub.autoRenew,
        plan: {
          id: sub.plan.id,
          code: sub.plan.code,
          name: sub.plan.name,
          price_monthly: Number(sub.plan.priceMonthly),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /merchant/subscription/renew — Idempotency-Key required.
// Body: { payment_method: 'zaincash' | 'kicard' }. No COD for subscriptions.
// Returns: { redirect_url, payment_id, gateway_ref_id, expires_at }
merchantSubscriptionRouter.post("/renew", idempotency(true), async (req, res, next) => {
  try {
    const merchantId = req.auth?.data?.merchant_id;
    if (!merchantId) throw new AppError("AUTH_004");
    const parsed = RenewBodySchema.parse(req.body);
    const result = await initiateSubscription(
      { prisma },
      { merchantId, paymentMethod: parsed.payment_method },
    );
    ok(req, res, {
      payment_id: result.paymentId,
      gateway_ref_id: result.gatewayRefId,
      redirect_url: result.redirectUrl,
      expires_at: result.expiresAt,
    }, undefined, 201);
  } catch (err) {
    next(err);
  }
});
