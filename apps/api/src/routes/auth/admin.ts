import { Router } from "express";
import bcrypt from "bcryptjs";
import { Audience, PasswordLoginSchema } from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { issueTokens } from "../../services/auth/token.service.js";
import { userToDto } from "../../services/auth/dto.js";
import { ok } from "../../lib/respond.js";

export const adminAuthRouter = Router();

adminAuthRouter.post("/login", async (req, res, next) => {
  try {
    const parsed = PasswordLoginSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { phone: parsed.phone } });
    if (!user || user.role !== "admin" || !user.passwordHash || !user.isActive) {
      throw new AppError("AUTH_001");
    }
    const matched = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!matched) throw new AppError("AUTH_001");

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const tokens = issueTokens({ audience: Audience.admin, userId: user.id });
    ok(req, res, { user: userToDto(user), tokens });
  } catch (err) {
    next(err);
  }
});
