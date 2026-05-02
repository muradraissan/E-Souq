// Gateway redirect targets and the customer-facing status poller.
//
//  GET /api/v1/payments/_/callback?gateway=zaincash&ref=...&status=...&sig=...
//    The mock (and eventually real) gateway redirects the user here after
//    they confirm/cancel. We verify the signature, run the processor, then
//    302 to the web's return page where the user-facing UI takes over.
//
//  GET /api/v1/payments/:gatewayRefId/status
//    Polled by the web /payments/[gatewayRefId]/return page. Returns the
//    current payment + linked order/subscription view.

import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { ok } from "../../lib/respond.js";
import { AppError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { isGatewayName, resolveGateway } from "../../services/payments/index.js";
import {
  getPaymentStatus,
  processVerifiedResult,
} from "../../services/payments/processor.service.js";

export const paymentCallbackRouter = Router();

// Single endpoint — the gateway query param disambiguates which gateway's
// signature scheme to verify. Mounting per-gateway would also work but
// this matches the mock's `returnUrl` shape from initiate().
paymentCallbackRouter.get("/_/callback", async (req, res) => {
  const gatewayName = typeof req.query.gateway === "string" ? req.query.gateway : "";
  if (!isGatewayName(gatewayName)) {
    res.redirect(302, `${env.WEB_ORIGIN}/checkout?error=unknown_gateway`);
    return;
  }
  const gateway = resolveGateway(gatewayName);
  const flat: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.query)) {
    if (typeof v === "string") flat[k] = v;
    else if (Array.isArray(v) && typeof v[0] === "string") flat[k] = v[0];
  }
  const verified = gateway.verifyCallback(flat);
  if (!verified.valid) {
    logger.warn({ gateway: gatewayName, reason: verified.reason }, "rejected payment callback signature");
    res.redirect(302, `${env.WEB_ORIGIN}/checkout?error=invalid_signature`);
    return;
  }

  // Process — this is idempotent if the webhook already ran.
  await processVerifiedResult(
    { prisma },
    verified,
    { source: "callback", ipAddress: req.ip ?? null, userAgent: req.header("user-agent") ?? null },
  );

  // Hand off to the web return page. It polls /status until terminal.
  res.redirect(302, `${env.WEB_ORIGIN}/payments/${verified.gatewayRefId}/return`);
});

paymentCallbackRouter.get("/:gatewayRefId/status", async (req, res, next) => {
  try {
    const ref = req.params.gatewayRefId;
    if (!ref) throw new AppError("VALIDATION_001");
    const status = await getPaymentStatus(prisma, ref);
    if (!status) throw new AppError("RESOURCE_001");
    ok(req, res, status);
  } catch (err) {
    next(err);
  }
});
