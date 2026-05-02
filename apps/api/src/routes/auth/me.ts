import { Router, type Request, type Response, type NextFunction } from "express";
import { Audience } from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { merchantToDto, userToDto } from "../../services/auth/dto.js";
import { ok } from "../../lib/respond.js";
import {
  requireAdmin,
  requireCustomer,
  requireMerchant,
} from "../../middleware/auth.js";

export const meAuthRouter = Router();

async function meHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const auth = req.auth;
    if (!auth) throw new AppError("AUTH_003");
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      include: { merchant: auth.audience === Audience.merchant },
    });
    if (!user) throw new AppError("AUTH_003");
    const payload =
      auth.audience === Audience.merchant && user.merchant
        ? { user: userToDto(user), merchant: merchantToDto(user.merchant) }
        : { user: userToDto(user) };
    ok(req, res, payload);
  } catch (err) {
    next(err);
  }
}

// Three audience-specific paths so each portal verifies against its own secret.
meAuthRouter.get("/customer/me", requireCustomer, meHandler);
meAuthRouter.get("/merchant/me", requireMerchant, meHandler);
meAuthRouter.get("/admin/me", requireAdmin, meHandler);
