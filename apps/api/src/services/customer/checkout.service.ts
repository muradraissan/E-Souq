// Checkout. The hard parts:
//
//  1. Multi-store split — a single cart can hold items from N stores; we
//     create N orders, one per store, each with its own subtotal/total.
//  2. Atomic stock decrement — each line uses
//        UPDATE products SET stock = stock - qty
//        WHERE id = ? AND stock >= qty
//     and asserts updateMany.count === 1. If any line fails, the whole
//     transaction rolls back and no orders are created.
//  3. Snapshot — every order_item captures product name, primary image,
//     and unit price at purchase time, so later product edits/deletes
//     don't change historical orders.
//  4. Order number — sourced from the Postgres `order_number_seq`
//     sequence (race-free under concurrent checkout).

import type { Prisma, PrismaClient } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import type {
  CheckoutOutput,
  PaymentMethodInput,
  ShippingAddressOutput,
} from "@souq/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors.js";
import { allocateOrderNumber } from "../../lib/order-number.js";
import { visibleProductWhere } from "../../lib/visibility.js";
import { resolveGateway, type GatewayName } from "../payments/index.js";

export interface CheckoutDeps {
  prisma: PrismaClient;
}

export interface CheckoutActor {
  userId?: string;
  guestPhone?: string;
  guestName?: string;
  sessionId?: string;
}

export interface CreatedOrder {
  id: string;
  orderNumber: string;
  storeId: string;
  total: number;
}

export interface CheckoutResult {
  orders: CreatedOrder[];
  /** First gateway redirect (or null for COD). For multi-store electronic checkouts the
   *  caller walks `pending_payments` sequentially; the first url is also placed here
   *  for the common single-store case. */
  redirect_url: string | null;
  /** Per-order gateway URLs for electronic checkouts. Empty array for COD. */
  pending_payments: Array<{
    order_id: string;
    order_number: string;
    payment_id: string;
    gateway_ref_id: string;
    redirect_url: string;
  }>;
}

interface ResolvedItem {
  cartItemId: string;
  productId: string;
  storeId: string;
  merchantId: string;
  name: string;
  primaryImage: string | null;
  unitPrice: Decimal;
  quantity: number;
}

const SHIPPING_FEE_DEFAULT = 5000; // IQD — flat for MVP; per-governorate fees come later

/**
 * Run the full checkout pipeline. Throws AppError on any failure; success
 * returns the created orders. For ZainCash/KiCard, each order also gets
 * its own gateway transaction initiated; the customer is redirected to
 * the first one and the others are listed in `pending_payments` for
 * sequential redirects in the UI.
 */
export async function checkout(
  deps: CheckoutDeps,
  actor: CheckoutActor,
  body: CheckoutOutput,
): Promise<CheckoutResult> {
  if (!actor.userId) {
    if (!actor.guestPhone || !actor.guestName) {
      throw new AppError("VALIDATION_001", "اسم ورقم هاتف العميل مطلوبان لطلبات الضيوف");
    }
  }

  const cart = await loadCart(deps.prisma, actor);
  if (cart.items.length === 0) throw new AppError("CART_001");
  const resolved = await resolveItems(deps.prisma, cart.items);

  const grouped = groupByStore(resolved);
  const electronic = body.payment_method !== "cash_on_delivery";

  // Wrap creation in a single transaction so partial failures roll back
  // every order, every order_item, every payment, and every stock decrement.
  // Gateway calls happen AFTER the transaction commits so a hung gateway
  // can't roll back rows that already passed stock-decrement.
  type CreatedRow = CreatedOrder & { paymentId: string };
  const created = await deps.prisma.$transaction(async (tx) => {
    const out: CreatedRow[] = [];
    for (const [storeId, items] of grouped) {
      // Atomic stock decrement per line. If a line fails we throw and the
      // whole transaction is rolled back — refunding the rows decremented
      // earlier in this loop.
      for (const item of items) {
        const updated = await tx.product.updateMany({
          where: { id: item.productId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (updated.count === 0) {
          throw new AppError("CART_002", `الكمية المطلوبة من "${item.name}" لم تعد متوفرة`);
        }
      }

      const subtotal = items.reduce((sum, i) => sum.add(i.unitPrice.mul(i.quantity)), new Decimal(0));
      const shipping = new Decimal(SHIPPING_FEE_DEFAULT);
      const total = subtotal.add(shipping);

      const orderNumber = await allocateOrderNumber(tx);

      const order = await tx.order.create({
        data: {
          orderNumber,
          storeId,
          ...(actor.userId ? { userId: actor.userId } : {}),
          ...(!actor.userId && actor.guestPhone ? { guestPhone: actor.guestPhone } : {}),
          ...(!actor.userId && actor.guestName ? { guestName: actor.guestName } : {}),
          status: "pending",
          paymentMethod: body.payment_method,
          paymentStatus: "pending",
          subtotal,
          shippingFee: shipping,
          total,
          shippingAddress: shippingAddressToJson(body.shipping_address),
          ...(body.notes_to_merchant ? { notesToMerchant: body.notes_to_merchant } : {}),
          items: {
            create: items.map((i) => ({
              productId: i.productId,
              productNameSnapshot: i.name,
              productImageSnapshot: i.primaryImage,
              unitPrice: i.unitPrice,
              quantity: i.quantity,
              totalPrice: i.unitPrice.mul(i.quantity),
            })),
          },
        },
      });

      // Payment row is created in the same txn so an order is never visible
      // without its companion payment. Gateway initiation happens AFTER
      // commit (network call inside a txn would hold a row lock).
      const payment = await tx.payment.create({
        data: {
          payableType: "order",
          orderId: order.id,
          amount: total,
          currency: "IQD",
          gateway: gatewayFor(body.payment_method),
          status: "pending",
        },
      });

      out.push({
        id: order.id,
        orderNumber: order.orderNumber,
        storeId: order.storeId,
        total: Number(order.total),
        paymentId: payment.id,
      });
    }

    // Cart is consumed; clear it so subsequent loads return empty.
    await tx.cartItem.deleteMany({ where: { cartId: cart.cartId } });

    return out;
  });

  // Electronic methods: initiate the gateway for each order. Done outside
  // the DB transaction because gateway calls are network I/O.
  const pending: CheckoutResult["pending_payments"] = [];
  if (electronic) {
    const gateway = resolveGateway(body.payment_method as GatewayName);
    for (const o of created) {
      const init = await gateway.initiate({
        paymentId: o.paymentId,
        amount: o.total,
        currency: "IQD",
        returnUrl: `${env.API_PUBLIC_URL}/api/v1/payments/_/callback?gateway=${body.payment_method}`,
        webhookUrl: `${env.API_PUBLIC_URL}/api/v1/webhooks/${body.payment_method}`,
        description: `طلب ${o.orderNumber}`,
      });
      await deps.prisma.payment.update({
        where: { id: o.paymentId },
        data: { gatewayRefId: init.gatewayRefId, gatewayResponse: init.raw as never },
      });
      pending.push({
        order_id: o.id,
        order_number: o.orderNumber,
        payment_id: o.paymentId,
        gateway_ref_id: init.gatewayRefId,
        redirect_url: init.redirectUrl,
      });
    }
  }

  return {
    orders: created.map(({ paymentId: _, ...o }) => o),
    redirect_url: pending[0]?.redirect_url ?? null,
    pending_payments: pending,
  };
}

/**
 * Customer-cancelled order: only allowed while status='pending'.
 * Restores stock and writes the cancellation timestamp inside one transaction.
 */
export async function cancelOrder(
  deps: CheckoutDeps,
  actor: { userId?: string; guestPhone?: string },
  orderId: string,
  reason: string | undefined,
): Promise<void> {
  await deps.prisma.$transaction(async (tx) => {
    const where: Prisma.OrderWhereInput = {
      id: orderId,
      ...(actor.userId ? { userId: actor.userId } : {}),
      ...(!actor.userId && actor.guestPhone ? { guestPhone: actor.guestPhone } : {}),
      deletedAt: null,
    };
    const order = await tx.order.findFirst({
      where,
      include: { items: true },
    });
    if (!order) throw new AppError("RESOURCE_001");
    if (order.status !== "pending") throw new AppError("ORDER_002");

    // Restore stock atomically — same updateMany pattern, additive direction.
    for (const item of order.items) {
      if (!item.productId) continue;
      await tx.product.updateMany({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
      });
    }
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        ...(reason ? { cancelledReason: reason } : {}),
      },
    });
    await tx.payment.updateMany({
      where: { orderId: order.id, status: "pending" },
      data: { status: "failed" },
    });
  });
}

// ───── helpers ─────────────────────────────────────────────────────────

async function loadCart(prisma: PrismaClient, actor: CheckoutActor) {
  const where = actor.userId
    ? { userId: actor.userId }
    : { sessionId: actor.sessionId ?? "__missing__" };
  const cart = await prisma.cart.findFirst({
    where,
    include: { items: { include: { product: true } } },
  });
  if (!cart) throw new AppError("CART_001");
  return { cartId: cart.id, items: cart.items };
}

async function resolveItems(
  prisma: PrismaClient,
  cartItems: { id: string; productId: string; quantity: number }[],
): Promise<ResolvedItem[]> {
  if (cartItems.length === 0) return [];
  const productIds = cartItems.map((i) => i.productId);
  // Confirm every product is still visible; an expired-subscription store
  // mid-checkout means the cart contains stale items.
  const products = await prisma.product.findMany({
    where: { AND: [visibleProductWhere(), { id: { in: productIds } }] },
  });
  const byId = new Map(products.map((p) => [p.id, p] as const));
  const resolved: ResolvedItem[] = [];
  for (const ci of cartItems) {
    const p = byId.get(ci.productId);
    if (!p) throw new AppError("CART_003");
    resolved.push({
      cartItemId: ci.id,
      productId: p.id,
      storeId: p.storeId,
      merchantId: p.merchantId,
      name: p.name,
      primaryImage: p.images[0] ?? null,
      unitPrice: p.price,
      quantity: ci.quantity,
    });
  }
  return resolved;
}

function groupByStore(items: ResolvedItem[]): Map<string, ResolvedItem[]> {
  const m = new Map<string, ResolvedItem[]>();
  for (const it of items) {
    const list = m.get(it.storeId);
    if (list) list.push(it);
    else m.set(it.storeId, [it]);
  }
  return m;
}

function gatewayFor(method: PaymentMethodInput): "cash_on_delivery" | "zaincash" | "kicard" | "manual" {
  switch (method) {
    case "cash_on_delivery": return "cash_on_delivery";
    case "zaincash":         return "zaincash";
    case "kicard":           return "kicard";
  }
}

function shippingAddressToJson(addr: ShippingAddressOutput): Prisma.InputJsonValue {
  return {
    governorate: addr.governorate,
    city: addr.city,
    area: addr.area,
    street: addr.street,
    landmark: addr.landmark ?? null,
    phone: addr.phone,
  };
}
