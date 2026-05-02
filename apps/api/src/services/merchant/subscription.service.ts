// Subscription renewal initiation. Creates a trial-status placeholder
// Subscription row and a pending Payment row pointing at it, then asks the
// gateway to mint a redirect URL. The processor takes over from there:
// on success, it either flips this trial row to 'active' (first-time /
// post-expiry) or extends the merchant's currently-active subscription
// and cancels this placeholder.

import type { PrismaClient } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors.js";
import { resolveGateway, type GatewayName } from "../payments/index.js";

export interface InitiateSubscriptionDeps {
  prisma: PrismaClient;
}

export interface InitiateSubscriptionArgs {
  merchantId: string;
  paymentMethod: GatewayName;
}

export interface InitiateSubscriptionResult {
  paymentId: string;
  gatewayRefId: string;
  redirectUrl: string;
  expiresAt: string;
}

export async function initiateSubscription(
  deps: InitiateSubscriptionDeps,
  args: InitiateSubscriptionArgs,
): Promise<InitiateSubscriptionResult> {
  const plan = await deps.prisma.subscriptionPlan.findFirst({
    where: { code: "standard", isActive: true },
  });
  if (!plan) throw new AppError("SUBSCRIPTION_002");

  const gateway = resolveGateway(args.paymentMethod);

  // Create the placeholder subscription row + the pending payment row in one
  // transaction. The trial row's dates are placeholders — the processor
  // overwrites them on activation.
  const created = await deps.prisma.$transaction(async (tx) => {
    const placeholder = await tx.subscription.create({
      data: {
        merchantId: args.merchantId,
        planId: plan.id,
        status: "trial",
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // burn-in placeholder
        autoRenew: false,
      },
    });
    const payment = await tx.payment.create({
      data: {
        payableType: "subscription",
        subscriptionId: placeholder.id,
        amount: plan.priceMonthly,
        currency: "IQD",
        gateway: args.paymentMethod,
        status: "pending",
      },
    });
    return { placeholder, payment };
  });

  // Hit the gateway AFTER the payment row exists so even a hung gateway call
  // leaves a recoverable trail (the payment row stays 'pending' and is
  // visible to support).
  const result = await gateway.initiate({
    paymentId: created.payment.id,
    amount: Number(plan.priceMonthly),
    currency: "IQD",
    returnUrl: `${env.API_PUBLIC_URL}/api/v1/payments/_/callback?gateway=${args.paymentMethod}`,
    webhookUrl: `${env.API_PUBLIC_URL}/api/v1/webhooks/${args.paymentMethod}`,
    description: `اشتراك ${plan.name}`,
  });

  await deps.prisma.payment.update({
    where: { id: created.payment.id },
    data: {
      gatewayRefId: result.gatewayRefId,
      gatewayResponse: result.raw as never,
    },
  });

  // Verify the amount we just charged matches the plan price (defensive —
  // any divergence should fail loud immediately rather than under-bill).
  if (!new Decimal(result.raw.amount as number).equals(plan.priceMonthly)) {
    throw new AppError("INTERNAL_001", "gateway amount mismatch");
  }

  return {
    paymentId: created.payment.id,
    gatewayRefId: result.gatewayRefId,
    redirectUrl: result.redirectUrl,
    expiresAt: result.expiresAt.toISOString(),
  };
}
