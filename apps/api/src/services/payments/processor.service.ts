// Payment processor — the ONLY place that transitions a payment row from
// 'pending' to 'completed' / 'failed'. Both the user-redirect callback and
// the async webhook funnel through `processVerifiedResult`, so the logic
// is identical regardless of which arrives first.
//
// Idempotency:
//   - keyed on `payments.gateway_ref_id`
//   - if the payment is already in a terminal state we return early with
//     `alreadyFinal: true` and write NO audit log / no notification — that's
//     what makes duplicate webhook delivery safe.
//
// Audit log:
//   - one entry per terminal transition (`payment.completed`,
//     `payment.failed`, `subscription.activated`, `subscription.renewed`)
//   - never on idempotent replays
//
// Subscription activation:
//   - if any non-cancelled subscription with expiresAt > now exists, EXTEND
//     its expiresAt by the plan's billing period (default 30d)
//   - otherwise create a new subscription row, status='active',
//     starts_at=now(), expires_at=now()+30d

import type { Order, Payment, PrismaClient, Subscription } from "@prisma/client";
import { logger } from "../../lib/logger.js";
import { writeAuditLog } from "../../lib/audit.js";
import type { VerifiedStatus, VerifyResult } from "./gateway.interface.js";
import type { Notifier } from "../notifications/index.js";
import { consoleNotifier } from "../notifications/console.notifier.js";

export interface ProcessorDeps {
  prisma: PrismaClient;
  notifier?: Notifier;
}

export interface ProcessorContext {
  /** Where the verified result came from — affects audit metadata only. */
  source: "callback" | "webhook";
  /** IP/UA for audit log; optional */
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface ProcessOk {
  ok: true;
  alreadyFinal: boolean;
  payment: Payment;
  order?: Order | null;
  subscription?: Subscription | null;
}

export interface ProcessErr {
  ok: false;
  reason: "not_found" | "invalid_signature" | "internal_error";
  /** When non-fatal we still 200 so the gateway doesn't retry */
  message: string;
}

export type ProcessResult = ProcessOk | ProcessErr;

const SUBSCRIPTION_DURATION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Resolve a verified gateway result against the payments table and apply
 * the appropriate state transition. Idempotent on `gateway_ref_id`.
 */
export async function processVerifiedResult(
  deps: ProcessorDeps,
  result: VerifyResult,
  ctx: ProcessorContext,
): Promise<ProcessResult> {
  if (!result.valid) {
    return { ok: false, reason: "invalid_signature", message: result.reason ?? "invalid signature" };
  }
  const ref = result.gatewayRefId;
  if (!ref || !result.status) {
    return { ok: false, reason: "internal_error", message: "verified result missing fields" };
  }

  const notifier = deps.notifier ?? consoleNotifier;

  const payment = await deps.prisma.payment.findFirst({
    where: { gatewayRefId: ref },
  });
  if (!payment) {
    return { ok: false, reason: "not_found", message: `no payment for ref ${ref}` };
  }

  // Already final? No-op. This is the duplicate-webhook safety net.
  if (payment.status === "paid" || payment.status === "failed" || payment.status === "refunded") {
    return {
      ok: true,
      alreadyFinal: true,
      payment,
    };
  }

  // Cancelled / failed → mark failed and notify; order stays in pending so
  // the customer can retry.
  if (result.status === "failed" || result.status === "cancelled") {
    return processFailure(deps, payment, result, ctx, notifier);
  }

  // result.status === "completed"
  return processSuccess(deps, payment, result, ctx, notifier);
}

async function processSuccess(
  deps: ProcessorDeps,
  payment: Payment,
  result: VerifyResult,
  ctx: ProcessorContext,
  notifier: Notifier,
): Promise<ProcessOk> {
  const updated = await deps.prisma.$transaction(async (tx) => {
    const fresh = await tx.payment.findUnique({ where: { id: payment.id } });
    if (!fresh) throw new Error("payment vanished during transaction");
    // Re-check inside the txn to close the tiny window between findFirst
    // outside the txn and the update inside it.
    if (fresh.status === "paid" || fresh.status === "failed" || fresh.status === "refunded") {
      return { payment: fresh, order: null as Order | null, subscription: null as Subscription | null, alreadyFinal: true };
    }

    const paid = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "paid",
        paidAt: new Date(),
        gatewayResponse: (result.raw ?? {}) as never,
      },
    });

    let order: Order | null = null;
    let subscription: Subscription | null = null;

    if (paid.payableType === "order" && paid.orderId) {
      order = await tx.order.update({
        where: { id: paid.orderId },
        data: {
          paymentStatus: "paid",
          status: "confirmed",
          confirmedAt: new Date(),
        },
      });
    } else if (paid.payableType === "subscription" && paid.subscriptionId) {
      const out = await activateOrExtendSubscription(tx, paid.subscriptionId);
      subscription = out.subscription;
      return { payment: paid, order, subscription, subAction: out.action, alreadyFinal: false };
    }

    return { payment: paid, order, subscription, subAction: null as null, alreadyFinal: false };
  });

  if (!updated.alreadyFinal) {
    await writeAuditLog(deps.prisma, {
      action: "payment.completed",
      targetType: "payment",
      targetId: updated.payment.id,
      metadata: {
        gateway: updated.payment.gateway,
        gatewayRefId: updated.payment.gatewayRefId,
        amount: updated.payment.amount,
        source: ctx.source,
      },
      ipAddress: ctx.ipAddress ?? null,
      userAgent: ctx.userAgent ?? null,
    });

    if (updated.subscription) {
      await writeAuditLog(deps.prisma, {
        action: updated.subAction === "activated" ? "subscription.activated" : "subscription.renewed",
        targetType: "subscription",
        targetId: updated.subscription.id,
        metadata: {
          merchantId: updated.subscription.merchantId,
          expiresAt: updated.subscription.expiresAt.toISOString(),
          source: ctx.source,
        },
      });
    }

    // Best-effort notifications — never block the result.
    void notifier.sendPaymentSuccess(updated.payment, updated.order, updated.subscription).catch(() => undefined);
    if (updated.order) void notifier.sendOrderConfirmation(updated.order).catch(() => undefined);
    if (updated.subscription) void notifier.sendSubscriptionRenewed(updated.subscription).catch(() => undefined);
  }

  return {
    ok: true,
    alreadyFinal: updated.alreadyFinal,
    payment: updated.payment,
    order: updated.order,
    subscription: updated.subscription,
  };
}

async function processFailure(
  deps: ProcessorDeps,
  payment: Payment,
  result: VerifyResult,
  ctx: ProcessorContext,
  notifier: Notifier,
): Promise<ProcessOk> {
  const reason = result.failureReason ?? (result.status === "cancelled" ? "cancelled" : "declined");
  const updated = await deps.prisma.payment.update({
    where: { id: payment.id },
    data: {
      status: "failed",
      gatewayResponse: { ...(result.raw ?? {}), failure_reason: reason } as never,
    },
  });

  await writeAuditLog(deps.prisma, {
    action: "payment.failed",
    targetType: "payment",
    targetId: updated.id,
    metadata: {
      gateway: updated.gateway,
      gatewayRefId: updated.gatewayRefId,
      reason,
      source: ctx.source,
    },
  });

  void notifier.sendPaymentFailed(updated, reason).catch(() => undefined);

  return { ok: true, alreadyFinal: false, payment: updated };
}

/**
 * Activate or extend the merchant's subscription based on the just-paid
 * subscription payment row. The Subscription row was created at initiation
 * time with status='trial'; this function flips it active and extends.
 *
 * If the merchant already has an *active* subscription on a DIFFERENT row
 * (e.g. they paid twice in quick succession), we extend that one and leave
 * the just-initiated row at status='trial' to be reaped manually — losing
 * one row beats double-counting paid time.
 */
async function activateOrExtendSubscription(
  tx: Pick<PrismaClient, "subscription">,
  subscriptionId: string,
): Promise<{ subscription: Subscription; action: "activated" | "renewed" }> {
  const me = await tx.subscription.findUnique({ where: { id: subscriptionId } });
  if (!me) throw new Error(`subscription ${subscriptionId} vanished`);

  const now = new Date();
  // Look for a different active subscription that's still in the future — if
  // one exists this is a "renewed" event (we extend on top of remaining time).
  const otherActive = await tx.subscription.findFirst({
    where: {
      merchantId: me.merchantId,
      status: "active",
      id: { not: me.id },
      expiresAt: { gt: now },
    },
    orderBy: { expiresAt: "desc" },
  });

  if (otherActive) {
    // Extend the existing active subscription. Mark the freshly-paid `me`
    // row (which was created as a 'trial' placeholder by initiate()) as
    // cancelled so it doesn't pollute the active-subscription query —
    // its only job was to anchor the payment row's foreign key.
    const newExpiry = new Date(otherActive.expiresAt.getTime() + SUBSCRIPTION_DURATION_DAYS * DAY_MS);
    const [, updated] = await Promise.all([
      tx.subscription.update({
        where: { id: me.id },
        data: { status: "cancelled" },
      }),
      tx.subscription.update({
        where: { id: otherActive.id },
        data: { expiresAt: newExpiry, status: "active" },
      }),
    ]);
    return { subscription: updated, action: "renewed" };
  }

  // First-time activation OR previous subscription has lapsed. The `me` row
  // was created at initiation time as a placeholder — we fill it in here.
  const startsAt = me.expiresAt > now ? me.startsAt : now;
  const baseline = me.expiresAt > now ? me.expiresAt : now;
  const newExpiry = new Date(baseline.getTime() + SUBSCRIPTION_DURATION_DAYS * DAY_MS);
  const updated = await tx.subscription.update({
    where: { id: me.id },
    data: { status: "active", startsAt, expiresAt: newExpiry },
  });
  // "activated" if there was no prior active subscription on this merchant;
  // "renewed" if we're effectively renewing a recently-expired one.
  const everActive = await tx.subscription.findFirst({
    where: { merchantId: me.merchantId, id: { not: me.id }, status: { in: ["active", "expired"] } },
    select: { id: true },
  });
  return { subscription: updated, action: everActive ? "renewed" : "activated" };
}

/**
 * Public lookup used by the status-polling endpoint. Returns a
 * forward-safe slice of the payment record + linked order/subscription.
 */
export async function getPaymentStatus(
  prisma: Pick<PrismaClient, "payment" | "order" | "subscription">,
  gatewayRefId: string,
): Promise<{
  found: boolean;
  payment_status: "pending" | "paid" | "failed" | "refunded";
  payable_type: "order" | "subscription";
  order_number: string | null;
  subscription_id: string | null;
} | null> {
  const payment = await prisma.payment.findFirst({ where: { gatewayRefId } });
  if (!payment) return null;
  let orderNumber: string | null = null;
  if (payment.orderId) {
    const o = await prisma.order.findUnique({ where: { id: payment.orderId } });
    orderNumber = o?.orderNumber ?? null;
  }
  return {
    found: true,
    payment_status: payment.status as "pending" | "paid" | "failed" | "refunded",
    payable_type: payment.payableType as "order" | "subscription",
    order_number: orderNumber,
    subscription_id: payment.subscriptionId ?? null,
  };
}
