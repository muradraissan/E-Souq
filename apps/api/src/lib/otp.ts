import { randomInt } from "node:crypto";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";
import { logger } from "./logger.js";

interface OtpRecord {
  code: string;
  expiresAt: number; // epoch ms
  attempts: number;
}

interface RateBucket {
  windowStart: number;
  count: number;
}

const otpStore = new Map<string, OtpRecord>();
const minuteBucket = new Map<string, RateBucket>();
const hourBucket = new Map<string, RateBucket>();

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const PER_MINUTE_LIMIT = 3;
const PER_HOUR_LIMIT = 10;
const MAX_VERIFY_ATTEMPTS = 5;

function tickBucket(map: Map<string, RateBucket>, key: string, windowMs: number): RateBucket {
  const now = Date.now();
  const existing = map.get(key);
  if (!existing || now - existing.windowStart >= windowMs) {
    const bucket = { windowStart: now, count: 0 };
    map.set(key, bucket);
    return bucket;
  }
  return existing;
}

function generateCode(): string {
  // 6-digit numeric code, zero-padded
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/**
 * Generates and stores an OTP for the given canonical phone.
 * Enforces 3/min/phone and 10/hour/phone rate limits — throws AUTH_005 when exceeded.
 *
 * Returns the code only when DEMO_MODE is on; otherwise returns null and the caller
 * is expected to dispatch the code via SMS (Stage 5).
 */
export function generateOtp(phone: string): { code: string | null; ttlSeconds: number } {
  const minute = tickBucket(minuteBucket, phone, MINUTE_MS);
  if (minute.count >= PER_MINUTE_LIMIT) throw new AppError("AUTH_005");
  const hour = tickBucket(hourBucket, phone, HOUR_MS);
  if (hour.count >= PER_HOUR_LIMIT) throw new AppError("AUTH_005");

  minute.count += 1;
  hour.count += 1;

  const code = generateCode();
  otpStore.set(phone, {
    code,
    expiresAt: Date.now() + env.OTP_TTL_SECONDS * 1000,
    attempts: 0,
  });

  if (env.DEMO_MODE) {
    logger.info({ phone, code }, "OTP generated (DEMO_MODE)");
    return { code, ttlSeconds: env.OTP_TTL_SECONDS };
  }
  // In production, the SMS provider integration is wired here (Stage 5).
  logger.info({ phone }, "OTP generated; SMS dispatch pending integration");
  return { code: null, ttlSeconds: env.OTP_TTL_SECONDS };
}

/**
 * Verifies a 6-digit code for a phone. Throws AUTH_006 when invalid/expired/exhausted.
 * On success, the OTP is consumed (single-use).
 */
export function verifyOtp(phone: string, code: string): void {
  const rec = otpStore.get(phone);
  if (!rec) throw new AppError("AUTH_006");
  if (Date.now() > rec.expiresAt) {
    otpStore.delete(phone);
    throw new AppError("AUTH_006");
  }
  rec.attempts += 1;
  if (rec.attempts > MAX_VERIFY_ATTEMPTS) {
    otpStore.delete(phone);
    throw new AppError("AUTH_006");
  }
  if (rec.code !== code) throw new AppError("AUTH_006");
  // Single-use: consume on success
  otpStore.delete(phone);
}

// Test-only helper for resetting in-memory state.
export function __resetOtpStateForTests(): void {
  otpStore.clear();
  minuteBucket.clear();
  hourBucket.clear();
}
