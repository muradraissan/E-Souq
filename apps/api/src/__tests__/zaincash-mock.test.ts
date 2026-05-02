// Verifies the ZainCash mock's signature scheme + the user-facing surface.
// These are the bits that have to match the real gateway 1:1 — when real
// credentials arrive, only the HTTP client at the edge of `initiate` changes.

import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  zaincashMock,
} from "../services/payments/mocks/zaincash.mock.js";

const SECRET = "test-customer-secret-min-32-chars-XXXXXXX"; // matches vitest.config.ts JWT_CUSTOMER_SECRET only by coincidence

// We rely on env defaults from vitest.config.ts. ZAINCASH_SECRET there is
// "test-zaincash-secret-min-32-chars-XXXXXX" — set it explicitly here so the
// test is robust to env reordering. Vitest loads env BEFORE module imports
// only when declared in vitest.config.ts test.env, which we already do.

function sign(canonical: string): string {
  // Read the actual secret in use from process.env so this test stays in lock
  // step with the env loader, not with a duplicate constant.
  const secret = process.env.ZAINCASH_SECRET;
  if (!secret) throw new Error("ZAINCASH_SECRET not set in test env");
  return createHmac("sha256", secret).update(canonical).digest("hex");
}

describe("ZainCash mock — initiate", () => {
  it("issues a redirect URL with a session token, a UUID-shaped ref, and 15-minute expiry", async () => {
    const out = await zaincashMock.initiate({
      paymentId: "p_1",
      amount: 25000,
      currency: "IQD",
      returnUrl: "http://localhost:4000/api/v1/payments/_/callback?gateway=zaincash",
      webhookUrl: "http://localhost:4000/api/v1/webhooks/zaincash",
      description: "test",
    });
    expect(out.gatewayRefId).toMatch(/^zc_[0-9a-f-]{36}$/u);
    expect(out.redirectUrl).toContain("/mock-gateway/zaincash?token=");
    const ttl = out.expiresAt.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(14 * 60 * 1000);
    expect(ttl).toBeLessThanOrEqual(15 * 60 * 1000);
    expect(out.raw.amount).toBe(25000);
  });
});

describe("ZainCash mock — verifyCallback", () => {
  it("accepts a callback with a correct HMAC-SHA256 signature", () => {
    const params = { ref: "zc_abc", status: "success" };
    const canonical = `ref=${params.ref}&status=${params.status}`;
    const sig = sign(canonical);
    const result = zaincashMock.verifyCallback({ ...params, sig });
    expect(result.valid).toBe(true);
    expect(result.gatewayRefId).toBe("zc_abc");
    expect(result.status).toBe("completed");
  });

  it("rejects a callback with a tampered query parameter", () => {
    const params = { ref: "zc_abc", status: "success" };
    const canonical = `ref=${params.ref}&status=${params.status}`;
    const sig = sign(canonical);
    // Tamper status in the request without recomputing the signature.
    const result = zaincashMock.verifyCallback({ ref: params.ref, status: "failed", sig });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("bad signature");
  });

  it("rejects a callback missing the signature", () => {
    const result = zaincashMock.verifyCallback({ ref: "zc_abc", status: "success" });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("missing signature");
  });

  it("maps status correctly: success → completed, cancelled → cancelled, anything else → failed", () => {
    const make = (status: string) => {
      const canonical = `ref=zc_abc&status=${status}`;
      return { ref: "zc_abc", status, sig: sign(canonical) };
    };
    expect(zaincashMock.verifyCallback(make("success")).status).toBe("completed");
    expect(zaincashMock.verifyCallback(make("cancelled")).status).toBe("cancelled");
    expect(zaincashMock.verifyCallback(make("failed")).status).toBe("failed");
    expect(zaincashMock.verifyCallback(make("declined")).status).toBe("failed");
  });
});

describe("ZainCash mock — verifyWebhook", () => {
  it("accepts a webhook whose body matches the signature header", () => {
    const body = JSON.stringify({ ref: "zc_abc", status: "success", amount: 25000 });
    const sig = createHmac("sha256", process.env.ZAINCASH_SECRET!).update(body).digest("hex");
    const result = zaincashMock.verifyWebhook(body, { "x-zaincash-signature": sig });
    expect(result.valid).toBe(true);
    expect(result.gatewayRefId).toBe("zc_abc");
    expect(result.status).toBe("completed");
  });

  it("rejects a webhook with a tampered body", () => {
    const body = JSON.stringify({ ref: "zc_abc", status: "success", amount: 25000 });
    const sig = createHmac("sha256", process.env.ZAINCASH_SECRET!).update(body).digest("hex");
    const tampered = JSON.stringify({ ref: "zc_abc", status: "success", amount: 99999 });
    const result = zaincashMock.verifyWebhook(tampered, { "x-zaincash-signature": sig });
    expect(result.valid).toBe(false);
  });

  it("rejects a webhook with no signature header", () => {
    const body = JSON.stringify({ ref: "zc_abc", status: "success" });
    const result = zaincashMock.verifyWebhook(body, {});
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("missing signature header");
  });
});
