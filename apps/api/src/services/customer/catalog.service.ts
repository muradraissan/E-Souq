// Customer-facing catalog reads. Every query goes through visibleStoreWhere /
// visibleProductWhere so an expired-subscription store cannot leak through any
// path. Foreign products / hidden stores return RESOURCE_001 (404), never 403.

import type { Prisma, PrismaClient, Product, Store } from "@prisma/client";
import { visibleProductWhere, visibleStoreWhere } from "../../lib/visibility.js";
import { AppError } from "../../lib/errors.js";

export interface CatalogServiceDeps {
  prisma: Pick<PrismaClient, "category" | "store" | "product">;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

interface CursorPayload { id: string; createdAt: string }

function encodeCursor(p: CursorPayload): string {
  return Buffer.from(JSON.stringify(p), "utf8").toString("base64url");
}

function decodeCursor(c: string | undefined): CursorPayload | null {
  if (!c) return null;
  try {
    const json = Buffer.from(c, "base64url").toString("utf8");
    const parsed = JSON.parse(json) as CursorPayload;
    if (!parsed.id || !parsed.createdAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clampLimit(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
}

export interface ListResult<T> {
  rows: T[];
  next_cursor: string | null;
  has_more: boolean;
}

// ───── Categories ──────────────────────────────────────────────────────

export async function listCategories(deps: CatalogServiceDeps) {
  return deps.prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, slug: true, name: true, iconUrl: true, sortOrder: true },
  });
}

// ───── Stores (cursor-paginated) ───────────────────────────────────────

export async function listStores(
  deps: CatalogServiceDeps,
  query: { cursor?: string; limit?: unknown; q?: string },
): Promise<ListResult<Store>> {
  const limit = clampLimit(query.limit);
  const cursor = decodeCursor(query.cursor);

  const where: Prisma.StoreWhereInput = {
    AND: [
      visibleStoreWhere(),
      ...(query.q ? [{ name: { contains: query.q, mode: "insensitive" as const } }] : []),
      ...(cursor
        ? [
            {
              OR: [
                { createdAt: { lt: new Date(cursor.createdAt) } },
                { AND: [{ createdAt: new Date(cursor.createdAt) }, { id: { lt: cursor.id } }] },
              ],
            },
          ]
        : []),
    ],
  };

  const rows = await deps.prisma.store.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const trimmed = hasMore ? rows.slice(0, limit) : rows;
  const last = trimmed[trimmed.length - 1];

  return {
    rows: trimmed,
    next_cursor: hasMore && last ? encodeCursor({ id: last.id, createdAt: last.createdAt.toISOString() }) : null,
    has_more: hasMore,
  };
}

export async function getStoreBySlug(deps: CatalogServiceDeps, slug: string): Promise<Store> {
  const store = await deps.prisma.store.findFirst({
    where: { AND: [visibleStoreWhere(), { slug }] },
  });
  if (!store) throw new AppError("RESOURCE_001");
  return store;
}

// ───── Products ────────────────────────────────────────────────────────

export async function listProductsForStore(
  deps: CatalogServiceDeps,
  storeSlug: string,
  query: { cursor?: string; limit?: unknown; category_id?: string },
): Promise<ListResult<Product>> {
  // Resolve store first (404s for hidden stores).
  const store = await getStoreBySlug(deps, storeSlug);
  return listProductsImpl(deps, {
    ...query,
    where: {
      AND: [
        visibleProductWhere(),
        { storeId: store.id },
        ...(query.category_id ? [{ categoryId: query.category_id }] : []),
      ],
    },
  });
}

export async function listProductsCrossStore(
  deps: CatalogServiceDeps,
  query: {
    cursor?: string;
    limit?: unknown;
    q?: string;
    category_id?: string;
    min_price?: number;
    max_price?: number;
  },
): Promise<ListResult<Product>> {
  const priceFilter: Prisma.ProductWhereInput[] = [];
  if (query.min_price !== undefined) priceFilter.push({ price: { gte: query.min_price } });
  if (query.max_price !== undefined) priceFilter.push({ price: { lte: query.max_price } });

  return listProductsImpl(deps, {
    ...query,
    where: {
      AND: [
        visibleProductWhere(),
        ...(query.category_id ? [{ categoryId: query.category_id }] : []),
        ...(query.q
          ? [
              {
                OR: [
                  { name: { contains: query.q, mode: "insensitive" as const } },
                  { description: { contains: query.q, mode: "insensitive" as const } },
                ],
              } as Prisma.ProductWhereInput,
            ]
          : []),
        ...priceFilter,
      ],
    },
  });
}

async function listProductsImpl(
  deps: CatalogServiceDeps,
  args: { cursor?: string; limit?: unknown; where: Prisma.ProductWhereInput },
): Promise<ListResult<Product>> {
  const limit = clampLimit(args.limit);
  const cursor = decodeCursor(args.cursor);

  const cursorWhere: Prisma.ProductWhereInput | null = cursor
    ? {
        OR: [
          { createdAt: { lt: new Date(cursor.createdAt) } },
          { AND: [{ createdAt: new Date(cursor.createdAt) }, { id: { lt: cursor.id } }] },
        ],
      }
    : null;

  const where: Prisma.ProductWhereInput = cursorWhere
    ? { AND: [args.where, cursorWhere] }
    : args.where;

  const rows = await deps.prisma.product.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const trimmed = hasMore ? rows.slice(0, limit) : rows;
  const last = trimmed[trimmed.length - 1];

  return {
    rows: trimmed,
    next_cursor: hasMore && last ? encodeCursor({ id: last.id, createdAt: last.createdAt.toISOString() }) : null,
    has_more: hasMore,
  };
}

export async function getProductById(deps: CatalogServiceDeps, id: string): Promise<Product> {
  const product = await deps.prisma.product.findFirst({
    where: { AND: [visibleProductWhere(), { id }] },
  });
  if (!product) throw new AppError("RESOURCE_001");
  return product;
}

// ───── DTOs ───────────────────────────────────────────────────────────

export function storeToCustomerDto(s: Store) {
  return {
    id: s.id,
    slug: s.slug,
    name: s.name,
    description: s.description,
    logo_url: s.logoUrl,
    banner_url: s.bannerUrl,
  };
}

export function productToCustomerDto(p: Product) {
  return {
    id: p.id,
    store_id: p.storeId,
    category_id: p.categoryId,
    name: p.name,
    slug: p.slug,
    description: p.description,
    price: Number(p.price),
    compare_at_price: p.compareAtPrice !== null ? Number(p.compareAtPrice) : null,
    stock: p.stock,
    images: p.images,
    is_active: p.isActive,
  };
}
