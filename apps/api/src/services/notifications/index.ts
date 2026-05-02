// Notification interface. Stage 5 ships a console implementation; Stage 8
// adds the SMS/email-backed one. Every payment-related state change calls
// these — they MUST never throw (a failed notification can't block a
// successful payment).

import type { Order, Payment, Subscription } from "@prisma/client";

export interface Notifier {
  sendOrderConfirmation(order: Order): Promise<void>;
  sendPaymentSuccess(payment: Payment, order?: Order | null, subscription?: Subscription | null): Promise<void>;
  sendPaymentFailed(payment: Payment, reason: string | null): Promise<void>;
  sendSubscriptionRenewed(subscription: Subscription): Promise<void>;
}

export type { Order, Payment, Subscription };
