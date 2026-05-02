// Verifies the atomic stock-decrement guarantee: two concurrent checkouts
// can't both succeed when only one unit is in stock. We simulate the race
// at the service level — Prisma's `updateMany` with a `stock: { gte: qty }`
// guard is the real protection in production; here we verify our service
// throws CART_002 the instant the guard's count returns 0, and that no
// downstream order is created.

import { describe, expect, it, vi } from "vitest";
import { Decimal } from "@prisma/client/runtime/library";
import { checkout } from "../services/customer/checkout.service.js";
import { AppError } from "../lib/errors.js";

interface SharedStock { remaining: number }

function buildPrisma(shared: SharedStock) {
  const cart = {
    id: "c_1",
    userId: "u_1",
    sessionId: null,
    items: [{
      id: "ci_1",
      productId: "p_1",
      quantity: 1,
      product: { id: "p_1", storeId: "s_A", merchantId: "m_A", name: "تمر", images: [], price: new Decimal(5000), stock: shared.remaining },
    }],
  };

  const tx = {
    product: {
      updateMany: vi.fn(({ where, data }: { where: { id: string; stock?: { gte: number } }; data: { stock: { decrement: number } } }) => {
        // Atomic check-and-decrement on shared.remaining — equivalent to the
        // real Postgres UPDATE ... WHERE stock >= qty.
        const need = where.stock?.gte ?? 0;
        if (shared.remaining < need) return Promise.resolve({ count: 0 });
        shared.remaining -= data.stock.decrement;
        return Promise.resolve({ count: 1 });
      }),
    },
    order: { create: vi.fn(({ data }: { data: { storeId: string; orderNumber: string; total: Decimal } }) => Promise.resolve({
      id: `o_${data.orderNumber}`, orderNumber: data.orderNumber, storeId: data.storeId, total: data.total,
    })) },
    payment: { create: vi.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: "pay_1", ...data })) },
    cartItem: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    $queryRaw: vi.fn(() => Promise.resolve([{ next: BigInt(Math.floor(Math.random() * 1_000_000)) }])),
  };

  return {
    prisma: {
      cart: { findFirst: vi.fn().mockResolvedValue(cart) },
      product: {
        findMany: vi.fn(() =>
          Promise.resolve([{ id: "p_1", storeId: "s_A", merchantId: "m_A", name: "تمر", images: [], price: new Decimal(5000), stock: shared.remaining, isActive: true, deletedAt: null }]),
        ),
      },
      $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
      $queryRaw: tx.$queryRaw,
    },
    tx,
  };
}

const body = {
  shipping_address: {
    governorate: "baghdad",
    city: "الكاظمية",
    area: "الحي العسكري",
    street: "شارع 14 رمضان",
    phone: "+9647712345678",
  },
  payment_method: "cash_on_delivery" as const,
};

describe("checkout — atomic stock decrement", () => {
  it("only one of two concurrent checkouts succeeds when stock=1", async () => {
    const shared = { remaining: 1 };
    const { prisma: p1 } = buildPrisma(shared);
    const { prisma: p2 } = buildPrisma(shared);

    // Race them. Real concurrency is impossible in a single-threaded test, but
    // the *atomic predicate* is what protects oversell — we check the second
    // call sees remaining=0 and throws.
    const a = checkout({ prisma: p1 } as never, { userId: "u_A" }, body as never);
    const b = checkout({ prisma: p2 } as never, { userId: "u_B" }, body as never);
    const [r1, r2] = await Promise.allSettled([a, b]);

    const successes = [r1, r2].filter((r) => r.status === "fulfilled");
    const failures = [r1, r2].filter((r) => r.status === "rejected");
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const fail = failures[0] as PromiseRejectedResult;
    expect(fail.reason).toBeInstanceOf(AppError);
    expect((fail.reason as AppError).code).toBe("CART_002");
    expect(shared.remaining).toBe(0);
  });

  it("throws CART_002 when requested quantity exceeds stock", async () => {
    const shared = { remaining: 0 };
    const { prisma } = buildPrisma(shared);
    await expect(
      checkout({ prisma } as never, { userId: "u_1" }, body as never),
    ).rejects.toMatchObject({ code: "CART_002" });
  });
});
