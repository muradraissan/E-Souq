// Payment gateway abstraction. Both real (Stage 5+ production) and mock
// (current dev) gateways implement this interface. Services NEVER touch
// HTTP clients directly — they only call methods on the resolved gateway,
// so swapping the mock for the real implementation is a one-line change
// in services/payments/index.ts when credentials arrive.
//
// Signature schemes are gateway-specific and live entirely inside the
// implementation — `verifyCallback` and `verifyWebhook` return a
// boolean-flagged result rather than throwing, so the calling route can
// always log and 200-back without leaking failure shape to the gateway.

import type { PaymentGateway as PaymentGatewayName } from "@souq/shared";

export interface InitiateArgs {
  /** The Payment row's id — passed through as the gateway's invoice/order id */
  paymentId: string;
  /** Decimal amount in IQD as a Number (gateway-side limit ~10**8 — well within float precision) */
  amount: number;
  currency: "IQD";
  /** URL the gateway redirects the user to after they confirm/cancel */
  returnUrl: string;
  /** URL the gateway POSTs an async webhook to */
  webhookUrl: string;
  /** Free-form description shown on the gateway page */
  description: string;
}

export interface InitiateResult {
  /** URL the user is redirected to (browser location.href = this) */
  redirectUrl: string;
  /** Gateway-issued reference id; stored on `payments.gateway_ref_id` */
  gatewayRefId: string;
  /** Absolute time after which the gateway should reject the payment */
  expiresAt: Date;
  /** Raw response from the gateway (kept for audit/debug — already redacted of secrets) */
  raw: Record<string, unknown>;
}

export type VerifiedStatus = "completed" | "failed" | "cancelled";

export interface VerifyResult {
  valid: boolean;
  /** Set when valid=true */
  gatewayRefId?: string;
  status?: VerifiedStatus;
  failureReason?: string;
  /** Set when valid=false — for logging only, never returned to the gateway */
  reason?: string;
  /** Raw decoded payload for audit log */
  raw?: Record<string, unknown>;
}

export interface PaymentGateway {
  readonly name: Exclude<PaymentGatewayName, "cash_on_delivery" | "manual">;
  initiate(args: InitiateArgs): Promise<InitiateResult>;
  verifyCallback(query: Record<string, string | undefined>): VerifyResult;
  verifyWebhook(rawBody: string, headers: Record<string, string | string[] | undefined>): VerifyResult;
}

/** Mask a secret/signature for safe logging. Keeps first/last 4 chars. */
export function maskForLog(s: string | undefined | null): string {
  if (!s) return "";
  if (s.length <= 8) return "*".repeat(s.length);
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}
