// KiCard mock — same shape as ZainCash, distinct algo (HMAC-SHA512 base64).
// Two algos in the same shape exercise the abstraction; if a regression breaks
// one but not the other we'll see exactly which.

import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { kicardMock } from "../services/payments/mocks/kicard.mock.js";

function signQuery(params: Record<string, string>): string {
  const secret = process.env.KICARD_SECRET;
  if (!secret) throw new Error("KICARD_SECRET not set in test env");
  const keys = Object.keys(params).sort();
  const canonical = keys.map((k) => `${k}=${params[k]}`).join("&");
  return createHmac("sha512", secret).update(canonical).digest("base64");
}

function signBody(payload: Record<string, unknown>): string {
  const secret = process.env.KICARD_SECRET!;
  const keys = Object.keys(payload).sort();
  const sorted: Record<string, unknown> = {};
  for (const k of keys) sorted[k] = payload[k];
  return createHmac("sha512", secret).update(JSON.stringify(sorted)).digest("base64");
}

describe("KiCard mock — initiate", () => {
  it("issues a redirect URL pointing at the KiCard mock page with a session token", async () => {
    const out = await kicardMock.initiate({
      paymentId: "p_1",
      amount: 25000,
      currency: "IQD",
      returnUrl: "http://localhost:4000/api/v1/payments/_/callback?gateway=kicard",
      webhookUrl: "http://localhost:4000/api/v1/webhooks/kicard",
      description: "test",
    });
    expect(out.gatewayRefId).toMatch(/^kc_[0-9a-f-]{36}$/u);
    expect(out.redirectUrl).toContain("/mock-gateway/kicard?token=");
  });
});

describe("KiCard mock — verifyCallback (HMAC-SHA512 / base64)", () => {
  it("accepts a callback with a correct signature", () => {
    const params = { ref: "kc_abc", status: "success" };
    const sig = signQuery(params);
    const result = kicardMock.verifyCallback({ ...params, signature: sig });
    expect(result.valid).toBe(true);
    expect(result.gatewayRefId).toBe("kc_abc");
    expect(result.status).toBe("completed");
  });

  it("rejects on tampered query", () => {
    const sig = signQuery({ ref: "kc_abc", status: "success" });
    const result = kicardMock.verifyCallback({ ref: "kc_abc", status: "failed", signature: sig });
    expect(result.valid).toBe(false);
  });
});

describe("KiCard mock — verifyWebhook (canonical JSON, HMAC-SHA512 base64)", () => {
  it("accepts a webhook signed over canonical (sorted-key) JSON body", () => {
    const payload = { amount: 25000, ref: "kc_abc", status: "success" };
    const sig = signBody(payload);
    // Sender shuffled keys but signed canonically — verify accepts.
    const reorderedBody = JSON.stringify({ status: "success", ref: "kc_abc", amount: 25000 });
    const result = kicardMock.verifyWebhook(reorderedBody, { "x-kicard-signature": sig });
    expect(result.valid).toBe(true);
  });

  it("rejects on tampered body", () => {
    const payload = { amount: 25000, ref: "kc_abc", status: "success" };
    const sig = signBody(payload);
    const tampered = JSON.stringify({ amount: 99999, ref: "kc_abc", status: "success" });
    const result = kicardMock.verifyWebhook(tampered, { "x-kicard-signature": sig });
    expect(result.valid).toBe(false);
  });

  it("rejects on missing signature header", () => {
    const result = kicardMock.verifyWebhook(JSON.stringify({ ref: "kc_abc", status: "success" }), {});
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("missing signature header");
  });
});
