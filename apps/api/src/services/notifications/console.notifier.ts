// Dev-mode notifier — just logs. Every method is no-throw; if pino itself
// fails we still don't propagate (notification is best-effort by design).

import { logger } from "../../lib/logger.js";
import type { Notifier, Order, Payment, Subscription } from "./index.js";

async function logSafe(label: string, payload: Record<string, unknown>): Promise<void> {
  try {
    logger.info(payload, `notify:${label}`);
  } catch {
    // swallow — best effort
  }
}

export const consoleNotifier: Notifier = {
  async sendOrderConfirmation(order: Order) {
    await logSafe("order_confirmed", {
      orderNumber: order.orderNumber,
      to: order.guestPhone ?? `user:${order.userId}`,
      total: order.total,
    });
  },
  async sendPaymentSuccess(payment, order, subscription) {
    await logSafe("payment_success", {
      paymentId: payment.id,
      payableType: payment.payableType,
      amount: payment.amount,
      ...(order ? { orderNumber: order.orderNumber } : {}),
      ...(subscription ? { subscriptionId: subscription.id, expiresAt: subscription.expiresAt.toISOString() } : {}),
    });
  },
  async sendPaymentFailed(payment, reason) {
    await logSafe("payment_failed", {
      paymentId: payment.id,
      payableType: payment.payableType,
      reason: reason ?? null,
    });
  },
  async sendSubscriptionRenewed(subscription: Subscription) {
    await logSafe("subscription_renewed", {
      subscriptionId: subscription.id,
      merchantId: subscription.merchantId,
      newExpiresAt: subscription.expiresAt.toISOString(),
    });
  },
};
