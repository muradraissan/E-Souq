import { Router, type Request } from "express";
import {
  Audience,
  CheckoutSchema,
  OrderCancelSchema,
  OrderTrackingQuerySchema,
} from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { ok } from "../../lib/respond.js";
import { AppError } from "../../lib/errors.js";
import { idempotency } from "../../middleware/idempotency.js";
import { verifyAccessToken } from "../../lib/jwt.js";
import {
  cancelOrder,
  checkout,
  type CheckoutActor,
} from "../../services/customer/checkout.service.js";

export const customerOrdersRouter = Router();

// Soft-auth same as cart router: extract userId if a customer JWT is present,
// otherwise treat as guest. Either way, body is JSON parsed by the global
// security middleware; idempotency middleware runs after that.
function softAuth(req: Request): { userId?: string } {
  const header = req.header("authorization");
  const token = header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : null;
  if (!token) return {};
  try {
    const payload = verifyAccessToken(Audience.customer, token);
    return { userId: payload.sub };
  } catch {
    return {};
  }
}

customerOrdersRouter.post("/", idempotency(true), async (req, res, next) => {
  try {
    const auth = softAuth(req);
    const parsed = CheckoutSchema.parse(req.body);
    const actor: CheckoutActor = {
      ...(auth.userId ? { userId: auth.userId } : {}),
      ...(!auth.userId && parsed.guest_phone ? { guestPhone: parsed.guest_phone } : {}),
      ...(!auth.userId && parsed.guest_name ? { guestName: parsed.guest_name } : {}),
      ...(!auth.userId ? { sessionId: req.header("x-session-id") ?? undefined } : {}),
    };
    const result = await checkout({ prisma }, actor, parsed);
    ok(req, res, result, undefined, 201);
  } catch (err) {
    next(err);
  }
});

customerOrdersRouter.get("/", async (req, res, next) => {
  try {
    const auth = softAuth(req);
    if (!auth.userId) throw new AppError("AUTH_003");

    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.page_size) || 20));
    const where = { userId: auth.userId, deletedAt: null };

    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { items: true, store: { select: { id: true, slug: true, name: true } } },
      }),
    ]);

    ok(
      req,
      res,
      { orders: orders.map(toOrderDto) },
      {
        page,
        page_size: pageSize,
        total,
        total_pages: Math.max(1, Math.ceil(total / pageSize)),
      },
    );
  } catch (err) {
    next(err);
  }
});

customerOrdersRouter.get("/:order_number", async (req, res, next) => {
  try {
    const auth = softAuth(req);
    const orderNumber = req.params.order_number;
    if (!orderNumber) throw new AppError("VALIDATION_001");

    const phoneQuery = OrderTrackingQuerySchema.safeParse(req.query);
    const order = await prisma.order.findFirst({
      where: {
        orderNumber,
        deletedAt: null,
        ...(auth.userId ? { userId: auth.userId } : {}),
        ...(!auth.userId && phoneQuery.success ? { guestPhone: phoneQuery.data.phone } : {}),
      },
      include: { items: true, store: { select: { id: true, slug: true, name: true } } },
    });
    // 404 (not 403) for both wrong-owner and missing — never leak existence
    if (!order) throw new AppError("RESOURCE_001");
    ok(req, res, { order: toOrderDto(order) });
  } catch (err) {
    next(err);
  }
});

customerOrdersRouter.post("/:id/cancel", async (req, res, next) => {
  try {
    const auth = softAuth(req);
    const id = req.params.id;
    if (!id) throw new AppError("VALIDATION_001");
    const parsed = OrderCancelSchema.safeParse(req.body ?? {});
    const reason = parsed.success ? parsed.data.reason : undefined;

    // Guests provide their phone on cancel via X-Guest-Phone header (kept off
    // the URL so it isn't logged). Authenticated users don't need it.
    const guestPhone = req.header("x-guest-phone") ?? undefined;
    await cancelOrder(
      { prisma },
      {
        ...(auth.userId ? { userId: auth.userId } : {}),
        ...(!auth.userId && guestPhone ? { guestPhone } : {}),
      },
      id,
      reason,
    );
    ok(req, res, { cancelled: true });
  } catch (err) {
    next(err);
  }
});

// ───── DTO ─────────────────────────────────────────────────────────────

function toOrderDto(order: {
  id: string;
  orderNumber: string;
  storeId: string;
  store?: { id: string; slug: string; name: string } | null;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: unknown;
  shippingFee: unknown;
  total: unknown;
  shippingAddress: unknown;
  notesToMerchant: string | null;
  cancelledReason: string | null;
  placedAt: Date;
  confirmedAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  guestName: string | null;
  guestPhone: string | null;
  items: Array<{
    id: string;
    productId: string | null;
    productNameSnapshot: string;
    productImageSnapshot: string | null;
    unitPrice: unknown;
    quantity: number;
    totalPrice: unknown;
  }>;
}) {
  return {
    id: order.id,
    order_number: order.orderNumber,
    store: order.store ?? { id: order.storeId, slug: "", name: "" },
    status: order.status,
    payment_method: order.paymentMethod,
    payment_status: order.paymentStatus,
    subtotal: Number(order.subtotal),
    shipping_fee: Number(order.shippingFee),
    total: Number(order.total),
    shipping_address: order.shippingAddress,
    notes_to_merchant: order.notesToMerchant,
    cancelled_reason: order.cancelledReason,
    placed_at: order.placedAt.toISOString(),
    confirmed_at: order.confirmedAt?.toISOString() ?? null,
    shipped_at: order.shippedAt?.toISOString() ?? null,
    delivered_at: order.deliveredAt?.toISOString() ?? null,
    cancelled_at: order.cancelledAt?.toISOString() ?? null,
    guest_name: order.guestName,
    guest_phone: order.guestPhone,
    items: order.items.map((it) => ({
      id: it.id,
      product_id: it.productId,
      name: it.productNameSnapshot,
      image: it.productImageSnapshot,
      unit_price: Number(it.unitPrice),
      quantity: it.quantity,
      total_price: Number(it.totalPrice),
    })),
  };
}
