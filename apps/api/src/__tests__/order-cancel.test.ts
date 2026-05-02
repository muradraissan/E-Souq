import { describe, expect, it, vi } from "vitest";
import { cancelOrder } from "../services/customer/checkout.service.js";

function buildPrisma(opts: {
  order?: {
    id: string;
    userId: string | null;
    guestPhone: string | null;
    status: string;
    items: Array<{ productId: string; quantity: number }>;
  } | null;
}) {
  const stockRestores: Array<{ productId: string; increment: number }> = [];
  const orderUpdates: Array<{ status: string }> = [];

  const tx = {
    order: {
      findFirst: vi.fn().mockResolvedValue(opts.order ?? null),
      update: vi.fn(({ data }: { data: { status: string } }) => {
        orderUpdates.push({ status: data.status });
        return Promise.resolve({ id: opts.order?.id });
      }),
    },
    product: {
      updateMany: vi.fn(({ where, data }: { where: { id: string }; data: { stock: { increment: number } } }) => {
        stockRestores.push({ productId: where.id, increment: data.stock.increment });
        return Promise.resolve({ count: 1 });
      }),
    },
    payment: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };

  return {
    prisma: {
      $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
    },
    tx,
    stockRestores,
    orderUpdates,
  };
}

describe("cancelOrder", () => {
  it("restores stock for every line and marks order cancelled", async () => {
    const { prisma, stockRestores, orderUpdates } = buildPrisma({
      order: {
        id: "o_1",
        userId: "u_1",
        guestPhone: null,
        status: "pending",
        items: [
          { productId: "p_1", quantity: 2 },
          { productId: "p_2", quantity: 1 },
        ],
      },
    });
    await cancelOrder({ prisma } as never, { userId: "u_1" }, "o_1", "غيّرت رأيي");
    expect(stockRestores).toEqual([
      { productId: "p_1", increment: 2 },
      { productId: "p_2", increment: 1 },
    ]);
    expect(orderUpdates).toEqual([{ status: "cancelled" }]);
  });

  it("rejects with ORDER_002 when status is not pending", async () => {
    const { prisma } = buildPrisma({
      order: { id: "o_1", userId: "u_1", guestPhone: null, status: "shipped", items: [] },
    });
    await expect(cancelOrder({ prisma } as never, { userId: "u_1" }, "o_1", undefined)).rejects.toMatchObject({
      code: "ORDER_002",
    });
  });

  it("rejects with RESOURCE_001 when the order doesn't exist or isn't owned by caller", async () => {
    const { prisma } = buildPrisma({ order: null });
    await expect(cancelOrder({ prisma } as never, { userId: "u_other" }, "o_1", undefined)).rejects.toMatchObject({
      code: "RESOURCE_001",
    });
  });
});
