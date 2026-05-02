import { describe, expect, it, vi } from "vitest";
import type { Product } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import {
  getProductForMerchant,
  softDeleteProductForMerchant,
  updateProductForMerchant,
} from "../services/merchant/products.service.js";

function productOf(merchantId: string): Product {
  return {
    id: "p_1",
    storeId: "s_1",
    merchantId,
    categoryId: "c_1",
    name: "x",
    slug: "x-1",
    description: null,
    price: new Decimal(1000),
    compareAtPrice: null,
    stock: 0,
    images: [],
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };
}

/**
 * Service queries are scoped by merchantId in the same WHERE clause as the
 * id lookup. This factory simulates a Prisma table that holds rows owned by
 * one merchant — calls that ask for them under a different merchant id come
 * back null, which the service translates into RESOURCE_001 (not 403, not
 * 404 with a hint, not a row leak).
 */
function makeOwnedByDeps(ownerId: string) {
  const findFirst = vi.fn().mockImplementation((args: { where: { merchantId?: string } }) => {
    if (args.where.merchantId === ownerId) return Promise.resolve(productOf(ownerId));
    return Promise.resolve(null);
  });
  const update = vi.fn().mockResolvedValue(productOf(ownerId));
  const category = { findFirst: vi.fn().mockResolvedValue({ id: "c_1" }) };
  const store = { findFirst: vi.fn().mockResolvedValue({ id: "s_1" }) };
  return {
    prisma: {
      product: { findFirst, update, create: vi.fn() },
      category,
      store,
    } as unknown as Parameters<typeof getProductForMerchant>[0]["prisma"],
    spies: { findFirst, update },
  };
}

describe("Products IDOR safety", () => {
  it("404s when merchant B reads merchant A's product by id", async () => {
    const deps = makeOwnedByDeps("m_A");
    await expect(getProductForMerchant(deps, "m_B", "p_1")).rejects.toMatchObject({
      code: "RESOURCE_001",
    });
    // Validate the WHERE clause included merchantId — that's what protects the row.
    expect(deps.spies.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "p_1", merchantId: "m_B" }),
      }),
    );
  });

  it("returns the product when the owning merchant asks", async () => {
    const deps = makeOwnedByDeps("m_A");
    const out = await getProductForMerchant(deps, "m_A", "p_1");
    expect(out.id).toBe("p_1");
  });

  it("404s when merchant B updates merchant A's product", async () => {
    const deps = makeOwnedByDeps("m_A");
    await expect(
      updateProductForMerchant(deps, "m_B", "p_1", { name: "hijack" }),
    ).rejects.toMatchObject({ code: "RESOURCE_001" });
    expect(deps.spies.update).not.toHaveBeenCalled();
  });

  it("404s when merchant B soft-deletes merchant A's product", async () => {
    const deps = makeOwnedByDeps("m_A");
    await expect(softDeleteProductForMerchant(deps, "m_B", "p_1")).rejects.toMatchObject({
      code: "RESOURCE_001",
    });
    expect(deps.spies.update).not.toHaveBeenCalled();
  });
});
