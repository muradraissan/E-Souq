import { describe, expect, it, vi } from "vitest";
import { Decimal } from "@prisma/client/runtime/library";
import { mergeGuestCartIntoUser } from "../services/customer/cart.service.js";

function buildPrisma(opts: {
  sessionCart: {
    id: string;
    items: { productId: string; quantity: number; product: { id: string; price: Decimal | number; stock: number } }[];
  } | null;
  userCart: { id: string } | null;
  userCartExisting?: { productId: string; quantity: number; id: string }[];
}) {
  const cartUpdates: Array<{ id: string; data: unknown }> = [];
  const cartItemCreates: Array<{ cartId: string; productId: string; quantity: number }> = [];
  const cartItemUpdates: Array<{ id: string; quantity: number }> = [];
  const cartDeletes: Array<{ id: string }> = [];

  const tx = {
    cartItem: {
      findUnique: vi.fn(({ where }: { where: { cartId_productId: { cartId: string; productId: string } } }) => {
        const ex = (opts.userCartExisting ?? []).find(
          (e) => e.productId === where.cartId_productId.productId,
        );
        return Promise.resolve(ex ? { id: ex.id, quantity: ex.quantity } : null);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: { quantity: number } }) => {
        cartItemUpdates.push({ id: where.id, quantity: data.quantity });
        return Promise.resolve(null);
      }),
      create: vi.fn(({ data }: { data: { cartId: string; productId: string; quantity: number } }) => {
        cartItemCreates.push({ cartId: data.cartId, productId: data.productId, quantity: data.quantity });
        return Promise.resolve(null);
      }),
    },
    cart: {
      delete: vi.fn(({ where }: { where: { id: string } }) => {
        cartDeletes.push({ id: where.id });
        return Promise.resolve(null);
      }),
    },
  };

  const prisma = {
    cart: {
      findFirst: vi.fn(({ where }: { where: { sessionId?: string; userId?: string } }) => {
        if (where.sessionId) return Promise.resolve(opts.sessionCart);
        if (where.userId) return Promise.resolve(opts.userCart);
        return Promise.resolve(null);
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: unknown }) => {
        cartUpdates.push({ id: where.id, data });
        return Promise.resolve(null);
      }),
    },
    $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
  };

  return { prisma, cartUpdates, cartItemCreates, cartItemUpdates, cartDeletes };
}

describe("mergeGuestCartIntoUser", () => {
  it("returns merged:false when no session cart exists", async () => {
    const { prisma } = buildPrisma({ sessionCart: null, userCart: null });
    const result = await mergeGuestCartIntoUser(prisma as never, "sess_1", "u_1");
    expect(result).toEqual({ merged: false, summary: { items: 0 } });
  });

  it("re-parents the session cart when the user has no cart", async () => {
    const { prisma, cartUpdates } = buildPrisma({
      sessionCart: { id: "c_session", items: [{ productId: "p_1", quantity: 2, product: { id: "p_1", price: new Decimal(1000), stock: 10 } }] },
      userCart: null,
    });
    const result = await mergeGuestCartIntoUser(prisma as never, "sess_1", "u_1");
    expect(result.merged).toBe(true);
    expect(cartUpdates).toEqual([
      { id: "c_session", data: { userId: "u_1", sessionId: null } },
    ]);
  });

  it("sums quantities for duplicate products, capped at stock", async () => {
    const { prisma, cartItemUpdates, cartItemCreates, cartDeletes } = buildPrisma({
      sessionCart: {
        id: "c_session",
        items: [
          { productId: "p_dup", quantity: 3, product: { id: "p_dup", price: new Decimal(1000), stock: 5 } },
          { productId: "p_new", quantity: 1, product: { id: "p_new", price: new Decimal(2000), stock: 10 } },
        ],
      },
      userCart: { id: "c_user" },
      userCartExisting: [{ id: "ci_dup", productId: "p_dup", quantity: 4 }], // dup user already has 4, session adds 3 → cap at 5
    });
    await mergeGuestCartIntoUser(prisma as never, "sess_1", "u_1");
    // p_dup: existing 4 + session 3 = 7 → capped to 5
    expect(cartItemUpdates).toEqual([{ id: "ci_dup", quantity: 5 }]);
    // p_new: not in user cart yet → created
    expect(cartItemCreates).toEqual([{ cartId: "c_user", productId: "p_new", quantity: 1 }]);
    expect(cartDeletes).toEqual([{ id: "c_session" }]);
  });

  it("does not update an existing item when sum is already at the cap", async () => {
    const { prisma, cartItemUpdates, cartItemCreates, cartDeletes } = buildPrisma({
      sessionCart: {
        id: "c_session",
        items: [
          { productId: "p_dup", quantity: 3, product: { id: "p_dup", price: new Decimal(1000), stock: 5 } },
        ],
      },
      userCart: { id: "c_user" },
      userCartExisting: [{ id: "ci_dup", productId: "p_dup", quantity: 5 }], // already at stock
    });
    await mergeGuestCartIntoUser(prisma as never, "sess_1", "u_1");
    expect(cartItemUpdates).toEqual([]); // no op — already at cap
    expect(cartItemCreates).toEqual([]);
    expect(cartDeletes).toEqual([{ id: "c_session" }]);
  });
});
