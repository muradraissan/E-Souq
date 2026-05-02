import { describe, expect, it, vi } from "vitest";
import type { Product } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { createProductForMerchant } from "../services/merchant/products.service.js";
import { ProductCreateSchema } from "@souq/shared";

function makeDeps(opts: {
  hasStore?: boolean;
  categoryActive?: boolean;
}) {
  const created: Product = {
    id: "p_new",
    storeId: "s_1",
    merchantId: "m_1",
    categoryId: "c_1",
    name: "منتج",
    slug: "p-abc",
    description: null,
    price: new Decimal(2500),
    compareAtPrice: null,
    stock: 0,
    images: [],
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };
  const product = {
    create: vi.fn().mockResolvedValue(created),
    findFirst: vi.fn(),
    update: vi.fn(),
  };
  const category = {
    findFirst: vi.fn().mockResolvedValue(opts.categoryActive === false ? null : { id: "c_1" }),
  };
  const store = {
    findFirst: vi.fn().mockResolvedValue(opts.hasStore === false ? null : { id: "s_1" }),
  };
  return {
    prisma: { product, category, store } as unknown as Parameters<typeof createProductForMerchant>[0]["prisma"],
    spies: { product, category, store },
  };
}

const validInput = {
  name: "منتج تجريبي",
  description: "وصف",
  price: 2500,
  stock: 10,
  categoryId: "00000000-0000-0000-0000-000000000001",
  images: [],
  isActive: true,
};

describe("ProductCreate validation", () => {
  it("rejects price below the floor (250)", () => {
    const r = ProductCreateSchema.safeParse({ ...validInput, price: 100 });
    expect(r.success).toBe(false);
  });

  it("rejects non-integer price", () => {
    const r = ProductCreateSchema.safeParse({ ...validInput, price: 100.5 });
    expect(r.success).toBe(false);
  });

  it("rejects names that are too short", () => {
    const r = ProductCreateSchema.safeParse({ ...validInput, name: "ا" });
    expect(r.success).toBe(false);
  });

  it("rejects more than 5 images", () => {
    const r = ProductCreateSchema.safeParse({
      ...validInput,
      images: ["https://x/a", "https://x/b", "https://x/c", "https://x/d", "https://x/e", "https://x/f"],
    });
    expect(r.success).toBe(false);
  });

  it("accepts a minimal valid product", () => {
    const r = ProductCreateSchema.safeParse(validInput);
    expect(r.success).toBe(true);
  });
});

describe("createProductForMerchant", () => {
  it("creates a product when store exists and category is active", async () => {
    const deps = makeDeps({});
    const parsed = ProductCreateSchema.parse(validInput);
    const out = await createProductForMerchant(deps, "m_1", parsed);
    expect(out.id).toBe("p_new");
    expect(deps.spies.product.create).toHaveBeenCalledOnce();
  });

  it("rejects RESOURCE_001 when merchant hasn't created a store yet", async () => {
    const deps = makeDeps({ hasStore: false });
    const parsed = ProductCreateSchema.parse(validInput);
    await expect(createProductForMerchant(deps, "m_1", parsed)).rejects.toMatchObject({
      code: "RESOURCE_001",
    });
    expect(deps.spies.product.create).not.toHaveBeenCalled();
  });

  it("rejects VALIDATION_001 when category is missing/inactive", async () => {
    const deps = makeDeps({ categoryActive: false });
    const parsed = ProductCreateSchema.parse(validInput);
    await expect(createProductForMerchant(deps, "m_1", parsed)).rejects.toMatchObject({
      code: "VALIDATION_001",
    });
    expect(deps.spies.product.create).not.toHaveBeenCalled();
  });
});
