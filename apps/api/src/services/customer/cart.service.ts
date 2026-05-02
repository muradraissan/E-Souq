// Cart service. Resolves a cart by either userId or sessionId, auto-creating
// on first add. Validates stock and visibility on every mutation, mirroring
// the schema CHECK constraint that guarantees at least one identifier.

import type { Cart, PrismaClient, Product } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { AppError } from "../../lib/errors.js";
import { visibleProductWhere } from "../../lib/visibility.js";

export interface CartServiceDeps {
  prisma: Pick<PrismaClient, "cart" | "cartItem" | "product">;
}

export interface CartIdentity {
  userId?: string;
  sessionId?: string;
}

function requireIdentity(id: CartIdentity): void {
  if (!id.userId && !id.sessionId) {
    throw new AppError("VALIDATION_001", "تعذّر تحديد السلة");
  }
}

async function findOrCreateCart(deps: CartServiceDeps, id: CartIdentity): Promise<Cart> {
  requireIdentity(id);
  // Prefer user-owned cart if available; fall back to session cart.
  const existing = await deps.prisma.cart.findFirst({
    where: id.userId ? { userId: id.userId } : { sessionId: id.sessionId },
  });
  if (existing) return existing;
  return deps.prisma.cart.create({
    data: {
      ...(id.userId ? { userId: id.userId } : {}),
      ...(id.sessionId ? { sessionId: id.sessionId } : {}),
    },
  });
}

async function findCart(deps: CartServiceDeps, id: CartIdentity): Promise<Cart | null> {
  requireIdentity(id);
  return deps.prisma.cart.findFirst({
    where: id.userId ? { userId: id.userId } : { sessionId: id.sessionId },
  });
}

/**
 * Fetch cart with its items joined to live product snapshots. Returns an
 * empty list when no cart exists yet so the client doesn't have to special-
 * case the first-load state.
 */
export async function getCartView(deps: CartServiceDeps, id: CartIdentity) {
  const cart = await findCart(deps, id);
  if (!cart) return { cart: null, items: [] };
  const items = await deps.prisma.cartItem.findMany({
    where: { cartId: cart.id },
    include: { product: true },
    orderBy: { createdAt: "asc" },
  });
  return { cart, items };
}

/**
 * Validate that a product can be added to a cart:
 *   - exists, active, not soft-deleted
 *   - belongs to a store with an active subscription (visibleProductWhere)
 *   - has at least `quantity` in stock
 *
 * Returns the product or throws CART_002 / CART_003.
 */
async function loadCartableProduct(deps: CartServiceDeps, productId: string, quantity: number): Promise<Product> {
  const product = await deps.prisma.product.findFirst({
    where: { AND: [visibleProductWhere(), { id: productId }] },
  });
  if (!product) throw new AppError("CART_003");
  if (product.stock < quantity) throw new AppError("CART_002");
  return product;
}

export async function addItem(
  deps: CartServiceDeps,
  id: CartIdentity,
  productId: string,
  quantity: number,
) {
  const product = await loadCartableProduct(deps, productId, quantity);
  const cart = await findOrCreateCart(deps, id);

  // If the product is already in the cart, sum quantities — capped at stock.
  const existing = await deps.prisma.cartItem.findUnique({
    where: { cartId_productId: { cartId: cart.id, productId: product.id } },
  });
  const desired = (existing?.quantity ?? 0) + quantity;
  if (desired > product.stock) throw new AppError("CART_002");

  if (existing) {
    return deps.prisma.cartItem.update({
      where: { id: existing.id },
      data: { quantity: desired, priceAtAdd: product.price },
    });
  }
  return deps.prisma.cartItem.create({
    data: {
      cartId: cart.id,
      productId: product.id,
      quantity,
      priceAtAdd: product.price,
    },
  });
}

export async function updateItemQuantity(
  deps: CartServiceDeps,
  id: CartIdentity,
  itemId: string,
  quantity: number,
) {
  const item = await deps.prisma.cartItem.findUnique({
    where: { id: itemId },
    include: { cart: true, product: true },
  });
  if (!item) throw new AppError("RESOURCE_001");

  // Scope by identity — a session can't update another session's items by
  // guessing the cart_item id.
  const owns = id.userId ? item.cart.userId === id.userId : item.cart.sessionId === id.sessionId;
  if (!owns) throw new AppError("RESOURCE_001");

  // Live visibility / stock checks — a product whose store lapsed should
  // disappear from the cart on next mutation, not just at checkout.
  const product = await deps.prisma.product.findFirst({
    where: { AND: [visibleProductWhere(), { id: item.productId }] },
  });
  if (!product) throw new AppError("CART_003");
  if (quantity > product.stock) throw new AppError("CART_002");

  return deps.prisma.cartItem.update({
    where: { id: item.id },
    data: { quantity, priceAtAdd: product.price },
  });
}

export async function removeItem(deps: CartServiceDeps, id: CartIdentity, itemId: string) {
  const item = await deps.prisma.cartItem.findUnique({
    where: { id: itemId },
    include: { cart: true },
  });
  if (!item) throw new AppError("RESOURCE_001");
  const owns = id.userId ? item.cart.userId === id.userId : item.cart.sessionId === id.sessionId;
  if (!owns) throw new AppError("RESOURCE_001");
  await deps.prisma.cartItem.delete({ where: { id: item.id } });
}

export async function clearCart(deps: CartServiceDeps, id: CartIdentity): Promise<void> {
  const cart = await findCart(deps, id);
  if (!cart) return;
  await deps.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
}

/**
 * Merge a session cart into a user cart. Called from the OTP verify handler
 * when the request also carries an X-Session-Id.
 *
 * Behavior:
 *   - if no session cart exists → no-op
 *   - if user has no cart → re-parent the session cart to the user
 *     (preserves item ids, no duplicate writes)
 *   - if user has a cart → for each session item, merge into the user cart,
 *     summing quantities for duplicate products and capping at live stock.
 *     Session cart is deleted at the end.
 */
export async function mergeGuestCartIntoUser(
  prisma: PrismaClient,
  sessionId: string,
  userId: string,
): Promise<{ merged: boolean; summary: { items: number } }> {
  const sessionCart = await prisma.cart.findFirst({
    where: { sessionId },
    include: { items: { include: { product: true } } },
  });
  if (!sessionCart) return { merged: false, summary: { items: 0 } };

  const userCart = await prisma.cart.findFirst({ where: { userId } });

  // Fast path — no user cart yet, just re-assign the session cart.
  if (!userCart) {
    await prisma.cart.update({
      where: { id: sessionCart.id },
      data: { userId, sessionId: null },
    });
    return { merged: true, summary: { items: sessionCart.items.length } };
  }

  // Slow path — merge item by item inside a transaction.
  await prisma.$transaction(async (tx) => {
    for (const sItem of sessionCart.items) {
      const existing = await tx.cartItem.findUnique({
        where: { cartId_productId: { cartId: userCart.id, productId: sItem.productId } },
      });
      const stock = sItem.product.stock;
      if (existing) {
        const merged = Math.min(existing.quantity + sItem.quantity, stock);
        if (merged > existing.quantity) {
          await tx.cartItem.update({
            where: { id: existing.id },
            data: { quantity: merged, priceAtAdd: new Decimal(sItem.product.price) },
          });
        }
      } else {
        await tx.cartItem.create({
          data: {
            cartId: userCart.id,
            productId: sItem.productId,
            quantity: Math.min(sItem.quantity, stock),
            priceAtAdd: new Decimal(sItem.product.price),
          },
        });
      }
    }
    // CartItems cascade on Cart delete, so dropping the session cart cleans
    // everything up in one go.
    await tx.cart.delete({ where: { id: sessionCart.id } });
  });

  return { merged: true, summary: { items: sessionCart.items.length } };
}

// ───── DTOs ───────────────────────────────────────────────────────────

export function cartItemToDto(item: { id: string; productId: string; quantity: number; priceAtAdd: Decimal | string | number; createdAt: Date; product: Product }) {
  const livePrice = Number(item.product.price);
  const priceAtAdd = Number(item.priceAtAdd);
  return {
    id: item.id,
    product_id: item.productId,
    quantity: item.quantity,
    price_at_add: priceAtAdd,
    live_price: livePrice,
    price_changed: livePrice !== priceAtAdd,
    line_total: livePrice * item.quantity,
    product: {
      id: item.product.id,
      store_id: item.product.storeId,
      name: item.product.name,
      images: item.product.images,
      stock: item.product.stock,
      is_active: item.product.isActive,
    },
  };
}
