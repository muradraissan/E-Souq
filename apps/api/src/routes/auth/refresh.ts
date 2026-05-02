import { Router } from "express";
import { Audience, RefreshSchema } from "@souq/shared";
import { peekAudience, verifyRefreshToken } from "../../lib/jwt.js";
import { AppError } from "../../lib/errors.js";
import { issueTokens } from "../../services/auth/token.service.js";
import { blockJti, isJtiBlocked } from "../../services/auth/refresh-blocklist.js";
import { ok } from "../../lib/respond.js";
import { prisma } from "../../lib/prisma.js";

export const refreshAuthRouter = Router();

refreshAuthRouter.post("/refresh", async (req, res, next) => {
  try {
    const parsed = RefreshSchema.parse(req.body);
    const audience = peekAudience(parsed.refresh);
    if (!audience) throw new AppError("AUTH_003");

    const payload = verifyRefreshToken(audience, parsed.refresh);
    if (isJtiBlocked(payload.jti)) throw new AppError("AUTH_003");

    // Confirm the user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: { merchant: audience === Audience.merchant },
    });
    if (!user || !user.isActive) throw new AppError("AUTH_003");
    if (audience === Audience.merchant) {
      if (!user.merchant || user.merchant.deletedAt || user.merchant.verificationStatus !== "verified") {
        throw new AppError("AUTH_004");
      }
    }
    if (audience === Audience.admin && user.role !== "admin") throw new AppError("AUTH_004");
    if (audience === Audience.customer && user.role !== "customer") throw new AppError("AUTH_004");

    // Rotate: block the old jti, issue new tokens
    const remainingTtl = (payload.exp ?? Math.floor(Date.now() / 1000)) - Math.floor(Date.now() / 1000);
    if (remainingTtl > 0) blockJti(payload.jti, remainingTtl);

    const data = audience === Audience.merchant && user.merchant
      ? { merchant_id: user.merchant.id }
      : undefined;
    const tokens = issueTokens({ audience, userId: user.id, ...(data ? { data } : {}) });
    ok(req, res, { tokens });
  } catch (err) {
    next(err);
  }
});

refreshAuthRouter.post("/logout", async (req, res, next) => {
  try {
    const refresh = (req.body as { refresh?: string } | undefined)?.refresh;
    if (refresh) {
      const audience = peekAudience(refresh);
      if (audience) {
        try {
          const payload = verifyRefreshToken(audience, refresh);
          const remainingTtl = (payload.exp ?? Math.floor(Date.now() / 1000)) - Math.floor(Date.now() / 1000);
          if (remainingTtl > 0) blockJti(payload.jti, remainingTtl);
        } catch {
          // already invalid — nothing to block
        }
      }
    }
    ok(req, res, { logged_out: true });
  } catch (err) {
    next(err);
  }
});
