import { describe, expect, it, vi } from "vitest";
import { Decimal } from "@prisma/client/runtime/library";
import { checkout } from "../services/customer/checkout.service.js";

// We mock prisma at the call-site granularity needed by checkout.service.ts.
//
// Method shape (after Stage 5):
//   - cart.findFirst   → cart with items+products
//   - product.findMany → visible products
//   - $transaction(fn) → invokes fn with tx whose product/order/cartItem/payment
//                        methods we observe to assert behavior
//   - $queryRaw        → returns the next sequence value
//   - payment.update   → outside-of-txn call to attach gatewayRefId after
//                        the gateway initiate succeeds (electronic only)

interface MockProduct {
  id: string;
  storeId: string;
  merchantId: string;
  name: string;
  images: string[];
  price: number;
  stock: number;
}

function buildPrisma(opts: {
  products: MockProduct[];
  cartItems: { productId: string; quantity: number }[];
  cartUserId?: string | null;
  cartSessionId?: string | null;
}) {
  let nextSeq = 1n;
  let nextPaymentId = 1;
  const orderCreates: Array<{ storeId: string; itemCount: number; total: number; orderNumber: string }> = [];
  const paymentCreates: Array<{ orderId: string | null; amount: number; gateway: string }> = [];
  const paymentUpdates: Array<{ id: string; gatewayRefId?: string }> = [];
  const stockUpdates: Array<{ productId: string; decrement: number }> = [];

  const tx = {
    product: {
      updateMany: vi.fn(({ where, data }: { where: { id: string; stock?: { gte: number } }; data: { stock: { decrement: number } } }) => {
        const p = opts.products.find((x) => x.id === where.id);
        const need = where.stock?.gte ?? 0;
        if (!p || p.stock < need) return Promise.resolve({ count: 0 });
        p.stock -= data.stock.decrement;
        stockUpdates.push({ productId: p.id, decrement: data.stock.decrement });
        return Promise.resolve({ count: 1 });
      }),
    },
    order: {
      create: vi.fn(({ data }: { data: { storeId: string; orderNumber: string; total: Decimal; items: { create: unknown[] } } }) => {
        orderCreates.push({
          storeId: data.storeId,
          itemCount: data.items.create.length,
          total: Number(data.total),
          orderNumber: data.orderNumber,
        });
        return Promise.resolve({
          id: `o_${data.orderNumber}`,
          orderNumber: data.orderNumber,
          storeId: data.storeId,
          total: data.total,
        });
      }),
    },
    payment: {
      create: vi.fn(({ data }: { data: { orderId: string; amount: Decimal; gateway: string } }) => {
        const id = `pay_${nextPaymentId++}`;
        paymentCreates.push({ orderId: data.orderId, amount: Number(data.amount), gateway: data.gateway });
        return Promise.resolve({ id, ...data });
      }),
    },
    cartItem: { deleteMany: vi.fn().mockResolvedValue({ count: opts.cartItems.length }) },
    $queryRaw: vi.fn(() => Promise.resolve([{ next: nextSeq++ }])),
  };

  const prisma = {
    cart: {
      findFirst: vi.fn().mockResolvedValue({
        id: "c_1",
        userId: opts.cartUserId ?? null,
        sessionId: opts.cartSessionId ?? null,
        items: opts.cartItems.map((ci, idx) => ({
          id: `ci_${idx}`,
          productId: ci.productId,
          quantity: ci.quantity,
          product: opts.products.find((p) => p.id === ci.productId)!,
        })),
      }),
    },
    product: {
      findMany: vi.fn(() =>
        Promise.resolve(
          opts.products.map((p) => ({
            ...p,
            price: new Decimal(p.price),
            isActive: true,
            deletedAt: null,
          })),
        ),
      ),
    },
    payment: {
      // Called after the txn completes, only on electronic flows, to stamp
      // the gateway reference id back onto the payment row.
      update: vi.fn(({ where, data }: { where: { id: string }; data: { gatewayRefId?: string } }) => {
        paymentUpdates.push({ id: where.id, ...(data.gatewayRefId !== undefined ? { gatewayRefId: data.gatewayRefId } : {}) });
        return Promise.resolve({ id: where.id });
      }),
    },
    $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
    $queryRaw: tx.$queryRaw,
  };

  return { prisma, tx, orderCreates, paymentCreates, paymentUpdates, stockUpdates };
}

const validAddress = {
  governorate: "baghdad",
  city: "الكاظمية",
  area: "الحي العسكري",
  street: "شارع 14 رمضان، بناية رقم 5",
  phone: "+9647712345678",
} as const;

const validCheckoutBody = {
  shipping_address: validAddress,
  payment_method: "cash_on_delivery" as const,
};

describe("checkout — multi-store split (COD)", () => {
  it("creates one order per store when cart spans 2 stores", async () => {
    const { prisma, orderCreates, paymentCreates, stockUpdates, paymentUpdates } = buildPrisma({
      products: [
        { id: "p_1", storeId: "s_A", merchantId: "m_A", name: "تمر", images: ["x"], price: 5000, stock: 10 },
        { id: "p_2", storeId: "s_A", merchantId: "m_A", name: "زيت", images: ["y"], price: 12000, stock: 5 },
        { id: "p_3", storeId: "s_B", merchantId: "m_B", name: "هاتف", images: ["z"], price: 250000, stock: 2 },
      ],
      cartItems: [
        { productId: "p_1", quantity: 2 },
        { productId: "p_2", quantity: 1 },
        { productId: "p_3", quantity: 1 },
      ],
      cartUserId: "u_1",
    });

    const result = await checkout({ prisma } as never, { userId: "u_1" }, validCheckoutBody as never);

    expect(result.orders).toHaveLength(2);
    const stores = new Set(orderCreates.map((o) => o.storeId));
    expect(stores).toEqual(new Set(["s_A", "s_B"]));

    // COD: no redirect URL, no pending_payments, no gateway-ref updates.
    expect(result.redirect_url).toBeNull();
    expect(result.pending_payments).toEqual([]);
    expect(paymentUpdates).toEqual([]);
    // One payment row per order.
    expect(paymentCreates).toHaveLength(2);
    expect(paymentCreates.every((p) => p.gateway === "cash_on_delivery")).toBe(true);

    // Stock decremented for every line, exactly once.
    expect(stockUpdates.find((s) => s.productId === "p_1")?.decrement).toBe(2);
    expect(stockUpdates.find((s) => s.productId === "p_2")?.decrement).toBe(1);
    expect(stockUpdates.find((s) => s.productId === "p_3")?.decrement).toBe(1);
  });

  it("creates one order when cart is from a single store", async () => {
    const { prisma, orderCreates, paymentCreates } = buildPrisma({
      products: [
        { id: "p_1", storeId: "s_A", merchantId: "m_A", name: "تمر", images: ["x"], price: 5000, stock: 10 },
      ],
      cartItems: [{ productId: "p_1", quantity: 3 }],
      cartUserId: "u_1",
    });
    const result = await checkout({ prisma } as never, { userId: "u_1" }, validCheckoutBody as never);
    expect(result.orders).toHaveLength(1);
    expect(orderCreates[0]?.storeId).toBe("s_A");
    expect(paymentCreates).toHaveLength(1);
  });

  it("rejects guest checkout missing name or phone", async () => {
    const { prisma } = buildPrisma({
      products: [{ id: "p_1", storeId: "s_A", merchantId: "m_A", name: "تمر", images: [], price: 5000, stock: 10 }],
      cartItems: [{ productId: "p_1", quantity: 1 }],
      cartSessionId: "sess_1",
    });
    await expect(
      checkout({ prisma } as never, { sessionId: "sess_1" }, validCheckoutBody as never),
    ).rejects.toMatchObject({ code: "VALIDATION_001" });
  });

  it("allows guest checkout with name + phone", async () => {
    const { prisma, orderCreates } = buildPrisma({
      products: [{ id: "p_1", storeId: "s_A", merchantId: "m_A", name: "تمر", images: [], price: 5000, stock: 10 }],
      cartItems: [{ productId: "p_1", quantity: 1 }],
      cartSessionId: "sess_1",
    });
    const result = await checkout(
      { prisma } as never,
      { sessionId: "sess_1", guestName: "أحمد", guestPhone: "+9647712345678" },
      validCheckoutBody as never,
    );
    expect(result.orders).toHaveLength(1);
    expect(orderCreates[0]?.storeId).toBe("s_A");
  });
});
