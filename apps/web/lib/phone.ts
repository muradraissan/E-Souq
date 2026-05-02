// Mirror of apps/api/src/lib/phone.ts and packages/shared/src/schemas/auth.ts.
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

/**
 * Format a canonical phone for display: "+964 7XX XXX XXXX".
 * Returns the input unchanged if it isn't canonical.
 */
export function formatIraqiPhone(canonical: string): string {
  if (!isCanonicalIraqiPhone(canonical)) return canonical;
  const local = canonical.slice(4); // "7XXXXXXXXX"
  return `+964 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}
