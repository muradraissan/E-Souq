// Mock KiCard gateway. Mirrors the ZainCash mock but with KiCard's stricter
// signature scheme:
//   - HMAC-SHA512 (vs SHA256)
//   - Base64-encoded (vs hex)
//   - Webhook body canonicalized as sorted-key JSON (vs raw body)
//   - Header is `x-kicard-signature`
//
// Two distinct algos in the same shape exercise the abstraction — when real
// KiCard credentials arrive, only the inputs to the HMAC change; the calling
// code stays identical.

import { createHmac, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../../../config/env.js";
import type {
  InitiateArgs,
  InitiateResult,
  PaymentGateway,
  VerifyResult,
} from "../gateway.interface.js";

const SIG_PARAM = "signature";

// Whitelist of fields that participate in the signed callback payload.
// See zaincash.mock.ts for the full rationale — same pattern here.
const SIGNED_FIELDS = ["ref", "status", "reason"] as const;

interface KiCardSessionToken {
  ref: string;
  amount: number;
  returnUrl: string;
  webhookUrl: string;
  description: string;
  exp: number;
}

function canonicalQuery(params: Record<string, string | undefined>): string {
  return SIGNED_FIELDS
    .filter((k) => params[k] !== undefined)
    .map((k) => `${k}=${params[k]}`)
    .join("&");
}

/** KiCard canonical body: sorted-key JSON (no whitespace). */
function canonicalBody(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort();
  const sorted: Record<string, unknown> = {};
  for (const k of keys) sorted[k] = obj[k];
  return JSON.stringify(sorted);
}

function sign(canonical: string): string {
  return createHmac("sha512", env.KICARD_SECRET).update(canonical).digest("base64");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export const kicardMock: PaymentGateway = {
  name: "kicard",

  async initiate(args: InitiateArgs): Promise<InitiateResult> {
    const ref = `kc_${randomUUID()}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const tokenPayload: KiCardSessionToken = {
      ref,
      amount: args.amount,
      returnUrl: args.returnUrl,
      webhookUrl: args.webhookUrl,
      description: args.description,
      exp: Math.floor(expiresAt.getTime() / 1000),
    };
    const token = jwt.sign(tokenPayload, env.KICARD_SECRET, { algorithm: "HS512" });

    const redirectUrl = `${env.API_PUBLIC_URL}/mock-gateway/kicard?token=${encodeURIComponent(token)}`;

    return {
      redirectUrl,
      gatewayRefId: ref,
      expiresAt,
      raw: {
        merchant_id: env.KICARD_MERCHANT_ID,
        invoice_id: ref,
        amount: args.amount,
      },
    };
  },

  verifyCallback(query: Record<string, string | undefined>): VerifyResult {
    const sig = query[SIG_PARAM];
    if (!sig) return { valid: false, reason: "missing signature" };
    const expected = sign(canonicalQuery(query));
    if (!safeEqual(sig, expected)) return { valid: false, reason: "bad signature" };

    const status = query.status as "success" | "failed" | "cancelled" | undefined;
    if (!status) return { valid: false, reason: "missing status" };
    const ref = query.ref;
    if (!ref) return { valid: false, reason: "missing ref" };

    const mapped: VerifyResult["status"] =
      status === "success" ? "completed" : status === "cancelled" ? "cancelled" : "failed";

    return {
      valid: true,
      gatewayRefId: ref,
      status: mapped,
      ...(status === "failed" ? { failureReason: query.reason ?? "declined" } : {}),
      raw: query as Record<string, unknown>,
    };
  },

  verifyWebhook(rawBody: string, headers: Record<string, string | string[] | undefined>): VerifyResult {
    const sigHeader = headers["x-kicard-signature"];
    const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    if (!sig) return { valid: false, reason: "missing signature header" };

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return { valid: false, reason: "invalid json" };
    }

    // KiCard signs the canonical (sorted-key) JSON, not the raw bytes — this
    // is the kind of detail we trip on at swap time, so the mock matches a
    // common real-world pattern.
    const expected = sign(canonicalBody(parsed));
    if (!safeEqual(sig, expected)) return { valid: false, reason: "bad signature" };

    const ref = typeof parsed.ref === "string" ? parsed.ref : undefined;
    const status = typeof parsed.status === "string" ? parsed.status : undefined;
    if (!ref || !status) return { valid: false, reason: "missing ref or status" };

    const mapped: VerifyResult["status"] =
      status === "success" ? "completed" : status === "cancelled" ? "cancelled" : "failed";

    return {
      valid: true,
      gatewayRefId: ref,
      status: mapped,
      ...(status === "failed" ? { failureReason: typeof parsed.reason === "string" ? parsed.reason : "declined" } : {}),
      raw: parsed,
    };
  },
};

// ───── Helpers used by the mock gateway HTML page ─────────────────────

export type DecodedKiCardToken = KiCardSessionToken;

export function decodeMockToken(token: string): DecodedKiCardToken | null {
  try {
    return jwt.verify(token, env.KICARD_SECRET, { algorithms: ["HS512"] }) as DecodedKiCardToken;
  } catch {
    return null;
  }
}

export function signRedirect(returnUrl: string, params: Record<string, string>): string {
  const canonical = canonicalQuery(params);
  const sig = sign(canonical);
  const url = new URL(returnUrl);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set(SIG_PARAM, sig);
  return url.toString();
}

export function signWebhook(payload: Record<string, unknown>): { body: string; signature: string } {
  const body = canonicalBody(payload);
  const signature = sign(body);
  return { body, signature };
}
