import { Router } from "express";
import bcrypt from "bcryptjs";
import {
  Audience,
  MerchantRegisterSchema,
  PasswordLoginSchema,
} from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { issueTokens } from "../../services/auth/token.service.js";
import { merchantToDto, userToDto } from "../../services/auth/dto.js";
import { ok } from "../../lib/respond.js";

export const merchantAuthRouter = Router();

merchantAuthRouter.post("/register", async (req, res, next) => {
  try {
    const parsed = MerchantRegisterSchema.parse(req.body);

    // Promotion policy:
    //   - merchant or admin already on this phone → CONFLICT_001 (default message)
    //   - customer with zero orders → promote in place (covers the "tested OTP
    //     first" case so a real merchant isn't locked out by their own browsing
    //     session)
    //   - customer with at least one order → reject with the support-handoff
    //     message (real purchase history; promoting blindly would let a merchant
    //     claim a customer's order trail)
    const existing = await prisma.user.findUnique({
      where: { phone: parsed.phone },
      include: { _count: { select: { orders: true } } },
    });
    if (existing) {
      if (existing.role !== "customer") {
        throw new AppError("CONFLICT_001");
      }
      if (existing._count.orders > 0) {
        throw new AppError(
          "CONFLICT_001",
          "هذا الرقم مسجل كزبون — تواصل مع الدعم لتحويل الحساب",
        );
      }
    }

    const passwordHash = await bcrypt.hash(parsed.password, 10);

    const result = await prisma.$transaction(async (tx) => {
      const user = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: {
              passwordHash,
              fullName: parsed.full_name,
              role: "merchant",
            },
          })
        : await tx.user.create({
            data: {
              phone: parsed.phone,
              passwordHash,
              fullName: parsed.full_name,
              role: "merchant",
            },
          });
      const merchant = await tx.merchant.create({
        data: {
          userId: user.id,
          businessName: parsed.business_name,
          businessPhone: parsed.business_phone ?? null,
          businessAddress: parsed.business_address ?? null,
          nationalIdNumber: parsed.national_id_number ?? null,
          // verificationStatus defaults to 'pending'
        },
      });
      return { user, merchant };
    });

    // No tokens issued at registration — merchant must wait for verification.
    ok(
      req,
      res,
      {
        user: userToDto(result.user),
        merchant: merchantToDto(result.merchant),
      },
      undefined,
      201,
    );
  } catch (err) {
    next(err);
  }
});

merchantAuthRouter.post("/login", async (req, res, next) => {
  try {
    const parsed = PasswordLoginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { phone: parsed.phone },
      include: { merchant: true },
    });
    if (!user || user.role !== "merchant" || !user.passwordHash) {
      throw new AppError("AUTH_001");
    }
    if (!user.isActive) {
      throw new AppError("AUTH_001");
    }
    const ok_ = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!ok_) throw new AppError("AUTH_001");

    if (!user.merchant) throw new AppError("AUTH_001");
    if (user.merchant.deletedAt) throw new AppError("AUTH_001");
    if (user.merchant.verificationStatus !== "verified") {
      // Returns merchant data so the web shell can show pending/rejected screen.
      throw new AppError("MERCHANT_001", undefined, {
        verification_status: user.merchant.verificationStatus,
        rejection_reason: user.merchant.rejectionReason,
      });
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const tokens = issueTokens({
      audience: Audience.merchant,
      userId: user.id,
      data: { merchant_id: user.merchant.id },
    });

    ok(req, res, {
      user: userToDto(user),
      merchant: merchantToDto(user.merchant),
      tokens,
    });
  } catch (err) {
    next(err);
  }
});
