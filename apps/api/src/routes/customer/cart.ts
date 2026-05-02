import { Router, type Request } from "express";
import { CartAddItemSchema, CartUpdateItemSchema } from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { ok } from "../../lib/respond.js";
import { AppError } from "../../lib/errors.js";
import { Audience } from "@souq/shared";
import { verifyAccessToken } from "../../lib/jwt.js";
import {
  addItem,
  cartItemToDto,
  clearCart,
  getCartView,
  removeItem,
  updateItemQuantity,
  type CartIdentity,
} from "../../services/customer/cart.service.js";

export const customerCartRouter = Router();

// Cart-aware soft auth: extract userId from a customer JWT if present, but
// don't require one — fall back to the session header for guests.
function resolveCartIdentity(req: Request): CartIdentity {
  const header = req.header("authorization");
  const token = header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : null;
  if (token) {
    try {
      const payload = verifyAccessToken(Audience.customer, token);
      return { userId: payload.sub };
    } catch {
      // Invalid customer token — fall through to session.
    }
  }
  const sessionId = req.header("x-session-id");
  if (!sessionId) {
    throw new AppError("VALIDATION_001", "X-Session-Id header is required for guest cart");
  }
  return { sessionId };
}

customerCartRouter.get("/", async (req, res, next) => {
  try {
    const identity = resolveCartIdentity(req);
    const view = await getCartView({ prisma }, identity);
    ok(req, res, {
      cart_id: view.cart?.id ?? null,
      items: view.items.map(cartItemToDto),
    });
  } catch (err) {
    next(err);
  }
});

customerCartRouter.post("/items", async (req, res, next) => {
  try {
    const identity = resolveCartIdentity(req);
    const parsed = CartAddItemSchema.parse(req.body);
    const item = await addItem({ prisma }, identity, parsed.product_id, parsed.quantity);
    const fresh = await prisma.cartItem.findUnique({
      where: { id: item.id },
      include: { product: true },
    });
    if (!fresh) throw new AppError("INTERNAL_001");
    ok(req, res, { item: cartItemToDto(fresh) }, undefined, 201);
  } catch (err) {
    next(err);
  }
});

customerCartRouter.patch("/items/:id", async (req, res, next) => {
  try {
    const identity = resolveCartIdentity(req);
    const id = req.params.id;
    if (!id) throw new AppError("VALIDATION_001");
    const parsed = CartUpdateItemSchema.parse(req.body);
    const item = await updateItemQuantity({ prisma }, identity, id, parsed.quantity);
    const fresh = await prisma.cartItem.findUnique({ where: { id: item.id }, include: { product: true } });
    if (!fresh) throw new AppError("INTERNAL_001");
    ok(req, res, { item: cartItemToDto(fresh) });
  } catch (err) {
    next(err);
  }
});

customerCartRouter.delete("/items/:id", async (req, res, next) => {
  try {
    const identity = resolveCartIdentity(req);
    const id = req.params.id;
    if (!id) throw new AppError("VALIDATION_001");
    await removeItem({ prisma }, identity, id);
    ok(req, res, { removed: true });
  } catch (err) {
    next(err);
  }
});

customerCartRouter.post("/clear", async (req, res, next) => {
  try {
    const identity = resolveCartIdentity(req);
    await clearCart({ prisma }, identity);
    ok(req, res, { cleared: true });
  } catch (err) {
    next(err);
  }
});
