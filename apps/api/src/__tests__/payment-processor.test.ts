// Payment processor — the single source of truth for state transitions.
// We mock prisma at the granularity the processor needs and assert:
//   - successful order payment → order confirmed + paid
//   - failed payment → payment failed, order stays pending
//   - duplicate webhook (already-final payment) → no-op, no double activation
//   - successful subscription payment → activated/renewed correctly
//   - bad-signature input → not processed

import { describe, expect, it, vi } from "vitest";
import { Decimal } from "@prisma/client/runtime/library";
import { processVerifiedResult } from "../services/payments/processor.service.js";

interface PaymentRow {
  id: string;
  status: "pending" | "paid" | "failed" | "refunded";
  payableType: "order" | "subscription";
  orderId: string | null;
  subscriptionId: string | null;
  gatewayRefId: string | null;
  gateway: string;
  amount: Decimal | number;
  paidAt: Date | null;
  gatewayResponse: unknown;
}

interface OrderRow {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  confirmedAt: Date | null;
}

interface SubscriptionRow {
  id: string;
  merchantId: string;
  status: "trial" | "active" | "expired" | "cancelled" | "past_due";
  startsAt: Date;
  expiresAt: Date;
}

function buildPrisma(opts: {
  payment: PaymentRow;
  order?: OrderRow | null;
  subscriptions?: SubscriptionRow[];
}) {
  const audits: Array<{ action: string; metadata: unknown }> = [];

  const payments = new Map<string, PaymentRow>([[opts.payment.id, { ...opts.payment }]]);
  const orders = new Map<string, OrderRow>(opts.order ? [[opts.order.id, { ...opts.order }]] : []);
  const subs = new Map<string, SubscriptionRow>((opts.subscriptions ?? []).map((s) => [s.id, { ...s }]));

  const tx = {
    payment: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) => Promise.resolve(payments.get(where.id) ?? null)),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<PaymentRow> }) => {
        const cur = payments.get(where.id);
        if (!cur) return Promise.resolve(null);
        const next = { ...cur, ...data };
        payments.set(where.id, next);
        return Promise.resolve(next);
      }),
    },
    order: {
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<OrderRow> }) => {
        const cur = orders.get(where.id);
        if (!cur) return Promise.resolve(null);
        const next = { ...cur, ...data };
        orders.set(where.id, next);
        return Promise.resolve(next);
      }),
    },
    subscription: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) => Promise.resolve(subs.get(where.id) ?? null)),
      findFirst: vi.fn(({ where }: { where: Record<string, unknown> }) => {
        // Crude predicate matching what activateOrExtendSubscription queries:
        //   { merchantId, status: 'active', id: { not: ... }, expiresAt: { gt: now } }
        // OR              { merchantId, id: { not: ... }, status: { in: [...] } }
        const merchantId = where.merchantId as string;
        const idNot = (where.id as { not?: string } | undefined)?.not;
        const status = where.status as string | { in: string[] } | undefined;
        const expiresAtGt = (where.expiresAt as { gt?: Date } | undefined)?.gt;
        const candidates = Array.from(subs.values()).filter((s) => {
          if (s.merchantId !== merchantId) return false;
          if (idNot && s.id === idNot) return false;
          if (typeof status === "string" && s.status !== status) return false;
          if (status && typeof status === "object" && "in" in status && !status.in.includes(s.status)) return false;
          if (expiresAtGt && s.expiresAt <= expiresAtGt) return false;
          return true;
        });
        // Order by expiresAt desc when query asks for it (close enough for tests)
        candidates.sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime());
        return Promise.resolve(candidates[0] ?? null);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<SubscriptionRow> }) => {
        const cur = subs.get(where.id);
        if (!cur) return Promise.resolve(null);
        const next = { ...cur, ...data };
        subs.set(where.id, next);
        return Promise.resolve(next);
      }),
    },
    auditLog: {
      create: vi.fn(({ data }: { data: { action: string; metadata: unknown } }) => {
        audits.push({ action: data.action, metadata: data.metadata });
        return Promise.resolve(null);
      }),
    },
  };

  const prisma = {
    ...tx,
    payment: {
      findFirst: vi.fn(({ where }: { where: { gatewayRefId: string } }) => {
        for (const p of payments.values()) if (p.gatewayRefId === where.gatewayRefId) return Promise.resolve(p);
        return Promise.resolve(null);
      }),
      // findUnique inside the txn comes off the tx object; outside the txn we
      // also call .update on the prisma instance for the failure path.
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<PaymentRow> }) => {
        const cur = payments.get(where.id);
        if (!cur) return Promise.resolve(null);
        const next = { ...cur, ...data };
        payments.set(where.id, next);
        return Promise.resolve(next);
      }),
    },
    auditLog: tx.auditLog,
    $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
  };

  return { prisma, payments, orders, subs, audits };
}

const ctx = { source: "webhook" as const };

describe("processVerifiedResult — order payment", () => {
  it("on success: marks payment paid, order confirmed, audit logs", async () => {
    const { prisma, payments, orders, audits } = buildPrisma({
      payment: { id: "p_1", status: "pending", payableType: "order", orderId: "o_1", subscriptionId: null, gatewayRefId: "zc_abc", gateway: "zaincash", amount: new Decimal(25000), paidAt: null, gatewayResponse: null },
      order: { id: "o_1", orderNumber: "SOUQ-2026-000001", status: "pending", paymentStatus: "pending", confirmedAt: null },
    });
    const result = await processVerifiedResult(
      { prisma } as never,
      { valid: true, gatewayRefId: "zc_abc", status: "completed" },
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.alreadyFinal).toBe(false);
    expect(payments.get("p_1")?.status).toBe("paid");
    expect(orders.get("o_1")?.status).toBe("confirmed");
    expect(orders.get("o_1")?.paymentStatus).toBe("paid");
    expect(audits.find((a) => a.action === "payment.completed")).toBeTruthy();
  });

  it("on failure: marks payment failed, order stays pending, no order confirmed audit", async () => {
    const { prisma, payments, orders, audits } = buildPrisma({
      payment: { id: "p_1", status: "pending", payableType: "order", orderId: "o_1", subscriptionId: null, gatewayRefId: "zc_abc", gateway: "zaincash", amount: new Decimal(25000), paidAt: null, gatewayResponse: null },
      order: { id: "o_1", orderNumber: "SOUQ-2026-000001", status: "pending", paymentStatus: "pending", confirmedAt: null },
    });
    await processVerifiedResult(
      { prisma } as never,
      { valid: true, gatewayRefId: "zc_abc", status: "failed", failureReason: "card_declined" },
      ctx,
    );
    expect(payments.get("p_1")?.status).toBe("failed");
    expect(orders.get("o_1")?.status).toBe("pending"); // unchanged — customer can retry
    expect(audits.find((a) => a.action === "payment.failed")).toBeTruthy();
    expect(audits.find((a) => a.action === "payment.completed")).toBeFalsy();
  });

  it("idempotent: replay on already-final payment is a no-op (no double activation)", async () => {
    const { prisma, audits } = buildPrisma({
      payment: { id: "p_1", status: "paid", payableType: "order", orderId: "o_1", subscriptionId: null, gatewayRefId: "zc_abc", gateway: "zaincash", amount: new Decimal(25000), paidAt: new Date(), gatewayResponse: null },
      order: { id: "o_1", orderNumber: "SOUQ-2026-000001", status: "confirmed", paymentStatus: "paid", confirmedAt: new Date() },
    });
    const result = await processVerifiedResult(
      { prisma } as never,
      { valid: true, gatewayRefId: "zc_abc", status: "completed" },
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.alreadyFinal).toBe(true);
    // No new audit entries on replay
    expect(audits).toEqual([]);
  });

  it("returns not_found for an unknown gateway ref (still 200 at HTTP layer)", async () => {
    const { prisma } = buildPrisma({
      payment: { id: "p_1", status: "pending", payableType: "order", orderId: "o_1", subscriptionId: null, gatewayRefId: "zc_abc", gateway: "zaincash", amount: 100, paidAt: null, gatewayResponse: null },
    });
    const result = await processVerifiedResult(
      { prisma } as never,
      { valid: true, gatewayRefId: "zc_unknown", status: "completed" },
      ctx,
    );
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.reason).toBe("not_found");
  });

  it("returns invalid_signature when verify result is invalid (no state change)", async () => {
    const { prisma, payments, audits } = buildPrisma({
      payment: { id: "p_1", status: "pending", payableType: "order", orderId: "o_1", subscriptionId: null, gatewayRefId: "zc_abc", gateway: "zaincash", amount: 100, paidAt: null, gatewayResponse: null },
    });
    const result = await processVerifiedResult(
      { prisma } as never,
      { valid: false, reason: "bad signature" },
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(payments.get("p_1")?.status).toBe("pending");
    expect(audits).toEqual([]);
  });
});

describe("processVerifiedResult — subscription payment", () => {
  it("first-time: flips trial sub to active and bumps expires_at by 30 days", async () => {
    const trial: SubscriptionRow = {
      id: "sub_trial",
      merchantId: "m_1",
      status: "trial",
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    };
    const { prisma, subs, audits } = buildPrisma({
      payment: { id: "p_1", status: "pending", payableType: "subscription", orderId: null, subscriptionId: "sub_trial", gatewayRefId: "zc_abc", gateway: "zaincash", amount: 25000, paidAt: null, gatewayResponse: null },
      subscriptions: [trial],
    });
    await processVerifiedResult(
      { prisma } as never,
      { valid: true, gatewayRefId: "zc_abc", status: "completed" },
      ctx,
    );
    const updated = subs.get("sub_trial")!;
    expect(updated.status).toBe("active");
    const ttlDays = (updated.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    // ~30 days, allowing for the placeholder expiresAt that was 1 day in the future
    expect(ttlDays).toBeGreaterThan(29);
    expect(ttlDays).toBeLessThan(32);
    // first-time activation
    expect(audits.find((a) => a.action === "subscription.activated")).toBeTruthy();
  });

  it("renewal mid-cycle: extends the existing active sub by 30d FROM its current expires_at, not from now", async () => {
    const now = Date.now();
    const inFiveDays = new Date(now + 5 * 24 * 60 * 60 * 1000);
    const active: SubscriptionRow = {
      id: "sub_active",
      merchantId: "m_1",
      status: "active",
      startsAt: new Date(now - 25 * 24 * 60 * 60 * 1000),
      expiresAt: inFiveDays,
    };
    const trial: SubscriptionRow = {
      id: "sub_trial",
      merchantId: "m_1",
      status: "trial",
      startsAt: new Date(),
      expiresAt: new Date(now + 24 * 60 * 60 * 1000),
    };
    const { prisma, subs, audits } = buildPrisma({
      payment: { id: "p_1", status: "pending", payableType: "subscription", orderId: null, subscriptionId: "sub_trial", gatewayRefId: "zc_abc", gateway: "zaincash", amount: 25000, paidAt: null, gatewayResponse: null },
      subscriptions: [active, trial],
    });
    await processVerifiedResult(
      { prisma } as never,
      { valid: true, gatewayRefId: "zc_abc", status: "completed" },
      ctx,
    );
    // Existing active sub was extended by 30 days from its own expires_at
    const extended = subs.get("sub_active")!;
    const expected = inFiveDays.getTime() + 30 * 24 * 60 * 60 * 1000;
    expect(Math.abs(extended.expiresAt.getTime() - expected)).toBeLessThan(1000);
    // Trial placeholder is cancelled — its only job was to anchor the payment FK.
    expect(subs.get("sub_trial")?.status).toBe("cancelled");
    expect(audits.find((a) => a.action === "subscription.renewed")).toBeTruthy();
  });
});
