// ZainCash webhook receiver. Always returns 200 — even on signature failure
// — so the gateway doesn't enter a retry loop. State changes only happen
// when verifyWebhook succeeds; everything else is logged and audited as a
// failed verification attempt for ops follow-up.

import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { logger } from "../../lib/logger.js";
import { writeAuditLog } from "../../lib/audit.js";
import { resolveGateway } from "../../services/payments/index.js";
import { processVerifiedResult } from "../../services/payments/processor.service.js";
import { maskForLog } from "../../services/payments/gateway.interface.js";

export const zaincashWebhookRouter = Router();

zaincashWebhookRouter.post("/", async (req, res) => {
  const raw = req.rawBody ?? "";
  const gateway = resolveGateway("zaincash");
  const verified = gateway.verifyWebhook(raw, req.headers as Record<string, string | string[] | undefined>);

  if (!verified.valid) {
    logger.warn(
      {
        path: "/webhooks/zaincash",
        sig: maskForLog(req.header("x-zaincash-signature") ?? ""),
        bodyLen: raw.length,
        reason: verified.reason,
      },
      "rejected ZainCash webhook",
    );
    await writeAuditLog(prisma, {
      action: "webhook.signature_invalid",
      targetType: "payment",
      metadata: { gateway: "zaincash", reason: verified.reason ?? "unknown" },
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
    logger.error({ result }, "zaincash webhook internal error");
  }
  res.status(200).json({ received: true });
});
