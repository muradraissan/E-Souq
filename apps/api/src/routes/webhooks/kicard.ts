// KiCard webhook receiver. Same shape as the ZainCash one — only the gateway
// resolved by name differs.

import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { logger } from "../../lib/logger.js";
import { writeAuditLog } from "../../lib/audit.js";
import { resolveGateway } from "../../services/payments/index.js";
import { processVerifiedResult } from "../../services/payments/processor.service.js";
import { maskForLog } from "../../services/payments/gateway.interface.js";

export const kicardWebhookRouter = Router();

kicardWebhookRouter.post("/", async (req, res) => {
  const raw = req.rawBody ?? "";
  const gateway = resolveGateway("kicard");
  const verified = gateway.verifyWebhook(raw, req.headers as Record<string, string | string[] | undefined>);

  if (!verified.valid) {
    logger.warn(
      {
        path: "/webhooks/kicard",
        sig: maskForLog(req.header("x-kicard-signature") ?? ""),
        bodyLen: raw.length,
        reason: verified.reason,
      },
      "rejected KiCard webhook",
    );
    await writeAuditLog(prisma, {
      action: "webhook.signature_invalid",
      targetType: "payment",
      metadata: { gateway: "kicard", reason: verified.reason ?? "unknown" },
      ipAddress: req.ip ?? null,
      userAgent: req.header("user-agent") ?? null,
    });
    res.status(200).json({ received: true });
    return;
  }

  const result = await processVerifiedResult(
    { prisma },
    verified,
    { source: "webhook", ipAddress: req.ip ?? null, userAgent: req.header("user-agent") ?? null },
  );

  if (!result.ok && result.reason === "internal_error") {
    logger.error({ result }, "kicard webhook internal error");
  }
  res.status(200).json({ received: true });
});
