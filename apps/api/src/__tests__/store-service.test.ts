import { describe, expect, it, vi } from "vitest";
import type { Store } from "@prisma/client";
import {
  createStoreForMerchant,
  isSlugAvailable,
  updateStoreForMerchant,
} from "../services/merchant/store.service.js";
import { AppError } from "../lib/errors.js";
import { SlugSchema, StoreCreateSchema } from "@souq/shared";

function storeOf(overrides: Partial<Store> = {}): Store {
  return {
    id: "s_1",
    merchantId: "m_1",
    slug: "metjar",
    name: "متجر",
    description: null,
    logoUrl: null,
    bannerUrl: null,
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    deletedAt: null,
    ...overrides,
  };
}

function makeDeps(opts: {
  storeBySlug?: Pick<Store, "id" | "merchantId"> | null;
  storeByMerchant?: Store | null;
  createdStore?: Store;
  updatedStore?: Store;
}) {
  const findFirst = vi.fn().mockImplementation((args: { where: unknown }) => {
    const where = args.where as { slug?: { equals: string }; merchantId?: string };
    if (where.slug?.equals !== undefined) {
      return Promise.resolve(opts.storeBySlug ?? null);
    }
    if (where.merchantId !== undefined) {
      return Promise.resolve(opts.storeByMerchant ?? null);
    }
    return Promise.resolve(null);
  });
  const create = vi.fn().mockResolvedValue(opts.createdStore ?? storeOf({ id: "s_new" }));
  const update = vi.fn().mockResolvedValue(opts.updatedStore ?? storeOf({ id: "s_1", name: "متجر مُحدَّث" }));
  return {
    prisma: {
      store: { findFirst, create, update },
    } as unknown as Parameters<typeof createStoreForMerchant>[0]["prisma"],
    spies: { findFirst, create, update },
  };
}

describe("StoreCreate validation", () => {
  it("rejects reserved slugs", () => {
    expect(StoreCreateSchema.safeParse({ name: "متجر", slug: "admin" }).success).toBe(false);
    expect(StoreCreateSchema.safeParse({ name: "متجر", slug: "api" }).success).toBe(false);
    expect(StoreCreateSchema.safeParse({ name: "متجر", slug: "auth" }).success).toBe(false);
  });

  it("rejects all-numeric slugs", () => {
    expect(SlugSchema.safeParse("123456").success).toBe(false);
  });

  it("rejects leading/trailing/consecutive hyphens", () => {
    expect(SlugSchema.safeParse("-foo").success).toBe(false);
    expect(SlugSchema.safeParse("foo-").success).toBe(false);
    expect(SlugSchema.safeParse("foo--bar").success).toBe(false);
  });

  it("normalizes case to lowercase", () => {
    const r = SlugSchema.safeParse("MyStore");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("mystore");
  });

  it("accepts valid slugs", () => {
    expect(SlugSchema.safeParse("my-store-1").success).toBe(true);
    expect(SlugSchema.safeParse("a1b2").success).toBe(true);
  });
});

describe("createStoreForMerchant", () => {
  it("creates when no existing store and slug is free", async () => {
    const deps = makeDeps({ storeByMerchant: null, storeBySlug: null });
    const out = await createStoreForMerchant(deps, "m_1", { name: "متجر", slug: "mystore" });
    expect(deps.spies.create).toHaveBeenCalledOnce();
    expect(out.id).toBeDefined();
  });

  it("rejects with CONFLICT_001 when merchant already has a store", async () => {
    const deps = makeDeps({ storeByMerchant: storeOf() });
    await expect(
      createStoreForMerchant(deps, "m_1", { name: "متجر", slug: "newone" }),
    ).rejects.toMatchObject({ code: "CONFLICT_001" });
    expect(deps.spies.create).not.toHaveBeenCalled();
  });

  it("rejects with CONFLICT_001 when slug is taken by another store", async () => {
    const deps = makeDeps({
      storeByMerchant: null,
      storeBySlug: { id: "s_other", merchantId: "m_other" },
    });
    await expect(
      createStoreForMerchant(deps, "m_1", { name: "متجر", slug: "taken" }),
    ).rejects.toBeInstanceOf(AppError);
    expect(deps.spies.create).not.toHaveBeenCalled();
  });
});

describe("isSlugAvailable", () => {
  it("returns true when slug is unused", async () => {
    const deps = makeDeps({ storeBySlug: null });
    expect(await isSlugAvailable(deps, "freshslug")).toBe(true);
  });

  it("returns false when another merchant owns the slug", async () => {
    const deps = makeDeps({ storeBySlug: { id: "s_other", merchantId: "m_other" } });
    expect(await isSlugAvailable(deps, "taken", "m_1")).toBe(false);
  });

  it("returns true when the slug belongs to the same merchant (PATCH case)", async () => {
    const deps = makeDeps({ storeBySlug: { id: "s_1", merchantId: "m_1" } });
    expect(await isSlugAvailable(deps, "metjar", "m_1")).toBe(true);
  });
});

describe("updateStoreForMerchant", () => {
  it("rejects with RESOURCE_001 when the merchant has no store", async () => {
    const deps = makeDeps({ storeByMerchant: null });
    await expect(updateStoreForMerchant(deps, "m_1", { name: "x" })).rejects.toMatchObject({
      code: "RESOURCE_001",
    });
  });

  it("updates when slug is unchanged", async () => {
    const deps = makeDeps({ storeByMerchant: storeOf({ slug: "metjar" }) });
    await updateStoreForMerchant(deps, "m_1", { name: "متجر مُحدَّث" });
    expect(deps.spies.update).toHaveBeenCalledOnce();
  });

  it("rejects with CONFLICT_001 when changing to a slug another merchant owns", async () => {
    const deps = makeDeps({
      storeByMerchant: storeOf({ slug: "metjar" }),
      storeBySlug: { id: "s_other", merchantId: "m_other" },
    });
    await expect(
      updateStoreForMerchant(deps, "m_1", { slug: "taken" }),
    ).rejects.toMatchObject({ code: "CONFLICT_001" });
    expect(deps.spies.update).not.toHaveBeenCalled();
  });
});
