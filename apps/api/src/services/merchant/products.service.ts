// Products business logic for the merchant portal.
//
// IDOR rule: every read/write that addresses a product by id MUST scope by
// merchantId in the same query. A foreign product looked up by guessing a
// UUID returns RESOURCE_001 (404) — never 403, never the row, never even an
// "exists" hint. Tests exercise this in src/__tests__/products-idor.test.ts.

import type { Prisma, PrismaClient, Product } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import type { ProductCreateOutput } from "@souq/shared";
import { ProductListQuerySchema } from "@souq/shared";
import { ulid } from "ulid";
import { AppError } from "../../lib/errors.js";

export interface ProductsServiceDeps {
  prisma: Pick<PrismaClient, "product" | "category" | "store">;
}

export interface ListResult {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
}

function buildSlug(name: string): string {
  // Slug is internal to (storeId, slug) uniqueness — Arabic characters are kept,
  // we just append a short random suffix to guarantee uniqueness without an
  // expensive collision check loop.
  const base = name.trim().slice(0, 60).replace(/\s+/gu, "-");
  return `${base}-${ulid().slice(-6).toLowerCase()}`;
}

async function ensureCategoryExists(
  deps: ProductsServiceDeps,
  categoryId: string,
): Promise<void> {
  const cat = await deps.prisma.category.findFirst({
    where: { id: categoryId, isActive: true },
    select: { id: true },
  });
  if (!cat) throw new AppError("VALIDATION_001", undefined, { categoryId: "الفئة غير صالحة" });
}

async function getStoreId(deps: ProductsServiceDeps, merchantId: string): Promise<string> {
  const store = await deps.prisma.store.findFirst({
    where: { merchantId, deletedAt: null },
    select: { id: true },
  });
  if (!store) {
    throw new AppError("RESOURCE_001", "أنشئ متجرك قبل إضافة منتجات");
  }
  return store.id;
}

export async function listProductsForMerchant(
  deps: ProductsServiceDeps,
  merchantId: string,
  rawQuery: unknown,
): Promise<ListResult> {
  // Zod's `transform` outputs `boolean | undefined` for is_active even though
  // input accepts the strings "true"/"false". Use the parsed (output) type.
  const q = ProductListQuerySchema.parse(rawQuery);

  const where: Prisma.ProductWhereInput = {
    merchantId,
    deletedAt: null,
    ...(q.category_id ? { categoryId: q.category_id } : {}),
    ...(q.is_active !== undefined ? { isActive: q.is_active } : {}),
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q, mode: "insensitive" } },
            { description: { contains: q.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, products] = await Promise.all([
    deps.prisma.product.count({ where }),
    deps.prisma.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.page_size,
      take: q.page_size,
    }),
  ]);

  return { products, total, page: q.page, pageSize: q.page_size };
}

export async function getProductForMerchant(
  deps: ProductsServiceDeps,
  merchantId: string,
  productId: string,
): Promise<Product> {
  const product = await deps.prisma.product.findFirst({
    where: { id: productId, merchantId, deletedAt: null },
  });
  if (!product) throw new AppError("RESOURCE_001");
  return product;
}

export async function createProductForMerchant(
  deps: ProductsServiceDeps,
  merchantId: string,
  input: ProductCreateOutput,
): Promise<Product> {
  const storeId = await getStoreId(deps, merchantId);
  await ensureCategoryExists(deps, input.categoryId);

  return deps.prisma.product.create({
    data: {
      merchantId,
      storeId,
      categoryId: input.categoryId,
      name: input.name,
      slug: buildSlug(input.name),
      description: input.description ?? null,
      price: new Decimal(input.price),
      compareAtPrice:
        input.compareAtPrice !== undefined && input.compareAtPrice !== null
          ? new Decimal(input.compareAtPrice)
          : null,
      stock: input.stock,
      images: input.images,
      isActive: input.isActive,
    },
  });
}

export async function updateProductForMerchant(
  deps: ProductsServiceDeps,
  merchantId: string,
  productId: string,
  input: Partial<ProductCreateOutput>,
): Promise<Product> {
  // Pre-flight scoped by merchantId — IDOR-safe.
  const existing = await deps.prisma.product.findFirst({
    where: { id: productId, merchantId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) throw new AppError("RESOURCE_001");

  if (input.categoryId) {
    await ensureCategoryExists(deps, input.categoryId);
  }

  return deps.prisma.product.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.price !== undefined ? { price: new Decimal(input.price) } : {}),
      ...(input.compareAtPrice !== undefined
        ? {
            compareAtPrice:
              input.compareAtPrice === null ? null : new Decimal(input.compareAtPrice),
          }
        : {}),
      ...(input.stock !== undefined ? { stock: input.stock } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.images !== undefined ? { images: input.images } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}

export async function softDeleteProductForMerchant(
  deps: ProductsServiceDeps,
  merchantId: string,
  productId: string,
): Promise<void> {
  // Same IDOR pattern: scope by merchantId so a guess can't soft-delete
  // someone else's row.
  const existing = await deps.prisma.product.findFirst({
    where: { id: productId, merchantId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) throw new AppError("RESOURCE_001");

  await deps.prisma.product.update({
    where: { id: existing.id },
    data: { deletedAt: new Date(), isActive: false },
  });
}

export function productToDto(p: Product) {
  return {
    id: p.id,
    store_id: p.storeId,
    merchant_id: p.merchantId,
    category_id: p.categoryId,
    name: p.name,
    slug: p.slug,
    description: p.description,
    price: Number(p.price),
    compare_at_price: p.compareAtPrice !== null ? Number(p.compareAtPrice) : null,
    stock: p.stock,
    images: p.images,
    is_active: p.isActive,
    created_at: p.createdAt.toISOString(),
    updated_at: p.updatedAt.toISOString(),
  };
}
