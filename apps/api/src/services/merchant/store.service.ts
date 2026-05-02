// Business logic for the merchant store profile.
// Returned by routes/merchant/store.ts; also testable in isolation with a
// mocked Prisma client.

import type { PrismaClient, Store } from "@prisma/client";
import type { StoreCreateOutput, StoreUpdateOutput } from "@souq/shared";
import { AppError } from "../../lib/errors.js";

export interface StoreServiceDeps {
  prisma: Pick<PrismaClient, "store">;
}

/** Find a store row that already uses this slug (case-insensitive). */
async function findBySlug(deps: StoreServiceDeps, slug: string): Promise<Pick<Store, "id"> | null> {
  // SlugSchema toLowerCase()s — but a defensive lower() at the DB level guards against
  // future code paths that bypass the schema.
  return deps.prisma.store.findFirst({
    where: { slug: { equals: slug, mode: "insensitive" } },
    select: { id: true },
  });
}

/**
 * Returns whether the slug is free for `merchantId`. The current merchant's
 * own store is allowed to keep its slug (used by PATCH).
 */
export async function isSlugAvailable(
  deps: StoreServiceDeps,
  slug: string,
  forMerchantId?: string,
): Promise<boolean> {
  const owner = await deps.prisma.store.findFirst({
    where: { slug: { equals: slug, mode: "insensitive" } },
    select: { id: true, merchantId: true },
  });
  if (!owner) return true;
  if (forMerchantId && owner.merchantId === forMerchantId) return true;
  return false;
}

export async function getStoreForMerchant(
  deps: StoreServiceDeps,
  merchantId: string,
): Promise<Store | null> {
  return deps.prisma.store.findFirst({
    where: { merchantId, deletedAt: null },
  });
}

export async function createStoreForMerchant(
  deps: StoreServiceDeps,
  merchantId: string,
  input: StoreCreateOutput,
): Promise<Store> {
  // Two pre-flights, both expressed as 409 CONFLICT_001:
  //  1. merchant already has a store (1:1 today)
  //  2. another store already owns this slug
  const existing = await deps.prisma.store.findFirst({
    where: { merchantId, deletedAt: null },
    select: { id: true },
  });
  if (existing) {
    throw new AppError("CONFLICT_001", "لديك متجر بالفعل");
  }

  const slugTaken = await findBySlug(deps, input.slug);
  if (slugTaken) {
    throw new AppError("CONFLICT_001", "الرابط مستخدم من متجر آخر");
  }

  return deps.prisma.store.create({
    data: {
      merchantId,
      name: input.name,
      slug: input.slug,
      description: input.description ?? null,
      isActive: true,
    },
  });
}

export async function updateStoreForMerchant(
  deps: StoreServiceDeps,
  merchantId: string,
  input: StoreUpdateOutput,
): Promise<Store> {
  const store = await deps.prisma.store.findFirst({
    where: { merchantId, deletedAt: null },
  });
  if (!store) throw new AppError("RESOURCE_001");

  if (input.slug && input.slug !== store.slug) {
    const taken = await findBySlug(deps, input.slug);
    if (taken && taken.id !== store.id) {
      throw new AppError("CONFLICT_001", "الرابط مستخدم من متجر آخر");
    }
  }

  return deps.prisma.store.update({
    where: { id: store.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      ...(input.bannerUrl !== undefined ? { bannerUrl: input.bannerUrl } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}

export function storeToDto(store: Store) {
  return {
    id: store.id,
    merchant_id: store.merchantId,
    slug: store.slug,
    name: store.name,
    description: store.description,
    logo_url: store.logoUrl,
    banner_url: store.bannerUrl,
    is_active: store.isActive,
    created_at: store.createdAt.toISOString(),
    updated_at: store.updatedAt.toISOString(),
  };
}
