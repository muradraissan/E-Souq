import { z } from "zod";

// Phone canonical form: +9647XXXXXXXXX (13 chars)
export const PhoneCanonicalSchema = z
  .string()
  .regex(/^\+9647\d{9}$/u, "phone must be in canonical form +9647XXXXXXXXX");

/**
 * Normalize a user-entered Iraqi phone to canonical +9647XXXXXXXXX.
 * Accepts: +9647XXXXXXXXX, 009647XXXXXXXXX, 07XXXXXXXXX, 7XXXXXXXXX.
 * Returns null if the input doesn't look like a valid Iraqi mobile.
 *
 * This logic must match apps/api/src/lib/phone.ts and apps/web/lib/phone.ts.
 */
export function normalizeIraqiPhone(input: string): string | null {
  if (typeof input !== "string") return null;
  // Strip everything except digits and a leading +
  const trimmed = input.trim();
  let digits = trimmed.replace(/[^\d+]/g, "");
  // Reduce 00964... → +964...
  if (digits.startsWith("00964")) digits = "+" + digits.slice(2);
  // 07XXXXXXXXX → +9647XXXXXXXXX
  if (digits.startsWith("07") && digits.length === 11) {
    digits = "+964" + digits.slice(1);
  }
  // 7XXXXXXXXX → +9647XXXXXXXXX
  if (/^7\d{9}$/u.test(digits)) digits = "+964" + digits;
  // 9647XXXXXXXXX → +9647XXXXXXXXX
  if (/^9647\d{9}$/u.test(digits)) digits = "+" + digits;
  return /^\+9647\d{9}$/u.test(digits) ? digits : null;
}

// Schema that accepts any reasonable Iraqi format and outputs canonical form.
export const PhoneInputSchema = z
  .string()
  .min(1, "phone is required")
  .transform((val, ctx) => {
    const canonical = normalizeIraqiPhone(val);
    if (!canonical) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "phone must be a valid Iraqi mobile number",
      });
      return z.NEVER;
    }
    return canonical;
  });

export const PasswordSchema = z
  .string()
  .min(8, "password must be at least 8 characters")
  .max(128, "password too long");

// Auth: customer OTP
export const OtpSendSchema = z.object({ phone: PhoneInputSchema });
export type OtpSendInput = z.input<typeof OtpSendSchema>;

export const OtpVerifySchema = z.object({
  phone: PhoneInputSchema,
  code: z
    .string()
    .regex(/^\d{6}$/u, "code must be 6 digits"),
});
export type OtpVerifyInput = z.input<typeof OtpVerifySchema>;

// Auth: merchant register
export const MerchantRegisterSchema = z.object({
  phone: PhoneInputSchema,
  password: PasswordSchema,
  full_name: z.string().min(2).max(120),
  business_name: z.string().min(2).max(180),
  business_phone: PhoneInputSchema.optional(),
  business_address: z.string().max(500).optional(),
  national_id_number: z.string().max(40).optional(),
});
export type MerchantRegisterInput = z.input<typeof MerchantRegisterSchema>;

// Auth: merchant / admin login
export const PasswordLoginSchema = z.object({
  phone: PhoneInputSchema,
  password: PasswordSchema,
});
export type PasswordLoginInput = z.input<typeof PasswordLoginSchema>;

// Auth: refresh
export const RefreshSchema = z.object({
  refresh: z.string().min(10),
});
export type RefreshInput = z.input<typeof RefreshSchema>;
