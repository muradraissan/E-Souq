import { z } from "zod";

export const RESERVED_SLUGS = [
  "admin",
  "api",
  "auth",
  "merchant",
  "merchants",
  "dev",
  "store",
  "stores",
  "product",
  "products",
  "cart",
  "checkout",
  "orders",
  "order",
  "categories",
  "category",
  "subscription",
  "subscriptions",
  "uploads",
  "static",
  "public",
  "www",
  "souq",
  "support",
  "help",
] as const;

const SLUG_LEN_MIN = 3;
const SLUG_LEN_MAX = 40;

/**
 * Slug rules (must mirror apps/api/src/lib/reserved-slugs.ts):
 *   - 3..40 chars
 *   - lowercase letters, digits, single hyphens
 *   - no leading/trailing hyphen
 *   - no consecutive hyphens
 *   - not all-numeric
 *   - not in RESERVED_SLUGS
 */
export const SlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(SLUG_LEN_MIN, "الرابط قصير جداً")
  .max(SLUG_LEN_MAX, "الرابط طويل جداً")
  .regex(/^[a-z0-9](?:[a-z0-9]|-(?!-))*[a-z0-9]$/u, "الرابط يقبل الحروف اللاتينية الصغيرة والأرقام والشرطة فقط")
  .refine((s) => !/^\d+$/u.test(s), "الرابط لا يمكن أن يكون أرقاماً فقط")
  .refine((s) => !RESERVED_SLUGS.includes(s as (typeof RESERVED_SLUGS)[number]), "الرابط محجوز");

export const StoreCreateSchema = z.object({
  name: z.string().trim().min(2, "اسم المتجر قصير").max(180, "اسم المتجر طويل"),
  slug: SlugSchema,
  description: z.string().trim().max(2000).optional(),
});
export type StoreCreateInput = z.input<typeof StoreCreateSchema>;
export type StoreCreateOutput = z.output<typeof StoreCreateSchema>;

export const StoreUpdateSchema = z.object({
  name: z.string().trim().min(2).max(180).optional(),
  slug: SlugSchema.optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  logoUrl: z.string().trim().url().nullable().optional(),
  bannerUrl: z.string().trim().url().nullable().optional(),
  isActive: z.boolean().optional(),
});
export type StoreUpdateInput = z.input<typeof StoreUpdateSchema>;
export type StoreUpdateOutput = z.output<typeof StoreUpdateSchema>;

export const SlugCheckQuerySchema = z.object({
  slug: SlugSchema,
});
