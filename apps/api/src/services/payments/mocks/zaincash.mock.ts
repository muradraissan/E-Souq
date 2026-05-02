// Mock ZainCash gateway. Mimics the real ZainCash redirect-then-callback flow
// closely enough that swapping in the real HTTP client is the only change:
//
//   - initiate() generates a UUID `gatewayRefId` and a JWT-encoded session
//     token (HMAC-SHA256-signed via ZAINCASH_SECRET) carrying the parameters
//     the mock gateway page needs. Real ZainCash returns its own session
//     token; here we mint our own so the mock UI is stateless.
//   - verifyCallback() validates an HMAC-SHA256 hex signature over a sorted
//     canonical query string. ZainCash's real callback signs roughly this
//     way (the field set differs slightly).
//   - verifyWebhook() validates an HMAC-SHA256 hex signature over the raw
//     JSON body, taken from the `x-zaincash-signature` header.
//
// Implementation notes that survive the mock→real swap unchanged:
//   - The `redirectUrl` returned by initiate() points at OUR mock-gateway
//     page in dev; in prod it will be the real ZainCash URL. Either way,
//     the rest of the system only cares that the URL eventually redirects
//     the user back with a verifiable signature.
//   - The signature canonicalization (sorted keys, "k=v" join, exclude the
//     signature field itself) is exactly the surface that needs to match
//     the real gateway's docs at swap time.

import { createHmac, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../../../config/env.js";
import type {
  InitiateArgs,
  InitiateResult,
  PaymentGateway,
  VerifyResult,
} from "../gateway.interface.js";

const SIG_PARAM = "sig";

// Whitelist of fields that participate in the signed callback payload.
// Anything else in the URL (e.g. `gateway=zaincash` used by our API to route
// to the right verifier) is routing metadata and must NOT contribute to the
// HMAC — otherwise URL composition breaks the signature.
const SIGNED_FIELDS = ["ref", "status", "reason"] as const;

interface ZainCashSessionToken {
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

function sign(canonical: string): string {
  return createHmac("sha256", env.ZAINCASH_SECRET).update(canonical).digest("hex");
}

/**
 * Constant-time string compare. `node:crypto.timingSafeEqual` requires equal
 * length, so we precheck length and bail short — that's not a timing-attack
 * surface (length-based bail leaks length, not content).
 */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export const zaincashMock: PaymentGateway = {
  name: "zaincash",

  async initiate(args: InitiateArgs): Promise<InitiateResult> {
    const ref = `zc_${randomUUID()}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const tokenPayload: ZainCashSessionToken = {
      ref,
      amount: args.amount,
      returnUrl: args.returnUrl,
      webhookUrl: args.webhookUrl,
      description: args.description,
      exp: Math.floor(expiresAt.getTime() / 1000),
    };
    // Use the gateway secret to sign the session token — same secret protects
    // the entire mock surface; in production the real gateway issues its own
    // session token.
    const token = jwt.sign(tokenPayload, env.ZAINCASH_SECRET, { algorithm: "HS256" });

    const redirectUrl = `${env.API_PUBLIC_URL}/mock-gateway/zaincash?token=${encodeURIComponent(token)}`;

    return {
      redirectUrl,
      gatewayRefId: ref,
      expiresAt,
      raw: {
        merchant_id: env.ZAINCASH_MERCHANT_ID,
        ref_id: ref,
        amount: args.amount,
      },
    };
  },

  verifyCallback(query: Record<string, string | undefined>): VerifyResult {
    const sig = query[SIG_PARAM];
    if (!sig) return { valid: false, reason: "missing signature" };
    const canonical = canonicalQuery(query);
    const expected = sign(canonical);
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
    const sigHeader = headers["x-zaincash-signature"];
    const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    if (!sig) return { valid: false, reason: "missing signature header" };
    const expected = createHmac("sha256", env.ZAINCASH_SECRET).update(rawBody).digest("hex");
    if (!safeEqual(sig, expected)) return { valid: false, reason: "bad signature" };

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return { valid: false, reason: "invalid json" };
    }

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

export interface DecodedZainCashToken extends ZainCashSessionToken {}

export function decodeMockToken(token: string): DecodedZainCashToken | null {
  try {
    return jwt.verify(token, env.ZAINCASH_SECRET, { algorithms: ["HS256"] }) as DecodedZainCashToken;
  } catch {
    return null;
  }
}

/** Produce a signed redirect URL back to the merchant's returnUrl. */
export function signRedirect(returnUrl: string, params: Record<string, string>): string {
  const canonical = canonicalQuery(params);
  const sig = sign(canonical);
  const url = new URL(returnUrl);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set(SIG_PARAM, sig);
  return url.toString();
}

/** Produce a signed webhook body + signature for fire-and-forget delivery. */
export function signWebhook(payload: Record<string, unknown>): { body: string; signature: string } {
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", env.ZAINCASH_SECRET).update(body).digest("hex");
  return { body, signature };
}
