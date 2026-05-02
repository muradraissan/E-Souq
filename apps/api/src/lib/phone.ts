// Iraqi phone normalization. Mirrored at:
// - apps/web/lib/phone.ts (display side)
// - packages/shared/src/schemas/auth.ts (Zod transform)
// All three implementations MUST agree.

export function normalizeIraqiPhone(input: string): string | null {
  if (typeof input !== "string") return null;
  let digits = input.trim().replace(/[^\d+]/g, "");
  if (digits.startsWith("00964")) digits = "+" + digits.slice(2);
  if (digits.startsWith("07") && digits.length === 11) digits = "+964" + digits.slice(1);
  if (/^7\d{9}$/u.test(digits)) digits = "+964" + digits;
  if (/^9647\d{9}$/u.test(digits)) digits = "+" + digits;
  return /^\+9647\d{9}$/u.test(digits) ? digits : null;
}

export function isCanonicalIraqiPhone(s: string): boolean {
  return /^\+9647\d{9}$/u.test(s);
}
