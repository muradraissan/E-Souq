import { Router } from "express";
import { OtpSendSchema, OtpVerifySchema, Audience } from "@souq/shared";
import { prisma } from "../../lib/prisma.js";
import { generateOtp } from "../../lib/otp.js";
import { issueTokens } from "../../services/auth/token.service.js";
import { userToDto } from "../../services/auth/dto.js";
import { resolveCustomerForOtp } from "../../services/auth/customer-otp.service.js";
import { mergeGuestCartIntoUser } from "../../services/customer/cart.service.js";
import { ok } from "../../lib/respond.js";
import { logger } from "../../lib/logger.js";

export const customerAuthRouter = Router();

customerAuthRouter.post("/otp/send", async (req, res, next) => {
  try {
    const parsed = OtpSendSchema.parse(req.body);
    const { code, ttlSeconds } = generateOtp(parsed.phone);
    const responseData = code === null
      ? { sent: true, ttl_seconds: ttlSeconds }
      : { sent: true, ttl_seconds: ttlSeconds, demo_code: code };
    ok(req, res, responseData);
  } catch (err) {
    next(err);
  }
});

customerAuthRouter.post("/otp/verify", async (req, res, next) => {
  try {
    const parsed = OtpVerifySchema.parse(req.body);
    const { user } = await resolveCustomerForOtp(parsed.phone, parsed.code, { prisma });
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // If the request also carries an X-Session-Id, the customer was browsing
    // as a guest; merge that cart into their (possibly empty) user cart now.
    // We swallow merge errors so an OTP login never fails because of cart
    // edge cases — but log them so we can investigate.
    const sessionId = req.header("x-session-id");
    if (sessionId) {
      try {
        await mergeGuestCartIntoUser(prisma, sessionId, user.id);
      } catch (mergeErr) {
        logger.error({ err: mergeErr, userId: user.id, sessionId }, "cart merge failed");
      }
    }

    const tokens = issueTokens({ audience: Audience.customer, userId: user.id });
    ok(req, res, { user: userToDto(user), tokens });
  } catch (err) {
    next(err);
  }
});
