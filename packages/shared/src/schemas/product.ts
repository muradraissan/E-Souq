import { z } from "zod";

const PRICE_MIN = 250; // IQD — anything below is almost certainly a typo
const PRICE_MAX = 99_999_999;
const NAME_MIN = 3;
const NAME_MAX = 100;
const DESC_MAX = 2000;
const STOCK_MIN = 0;
const STOCK_MAX = 999_999;
const IMAGES_MAX = 5;

export const ImageUrlSchema = z.string().trim().url();

const PriceSchema = z
  .number({ invalid_type_error: "السعر مطلوب" })
  .int("السعر يجب أن يكون عدداً صحيحاً")
  .min(PRICE_MIN, `الحد الأدنى للسعر ${PRICE_MIN}`)
  .max(PRICE_MAX);

const StockSchema = z
  .number({ invalid_type_error: "المخزون مطلوب" })
  .int("المخزون يجب أن يكون عدداً صحيحاً")
  .min(STOCK_MIN, "المخزون لا يمكن أن يكون سالباً")
  .max(STOCK_MAX);

export const ProductCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(NAME_MIN, "اسم المنتج قصير")
    .max(NAME_MAX, "اسم المنتج طويل"),
  description: z.string().trim().max(DESC_MAX, "الوصف طويل").optional(),
  price: PriceSchema,
  compareAtPrice: PriceSchema.nullable().optional(),
  stock: StockSchema.default(0),
  categoryId: z.string().uuid("الرجاء اختيار فئة"),
  images: z
    .array(ImageUrlSchema)
    .max(IMAGES_MAX, `الحد الأقصى ${IMAGES_MAX} صور`)
    .default([]),
  isActive: z.boolean().default(true),
});
export type ProductCreateInput = z.input<typeof ProductCreateSchema>;
export type ProductCreateOutput = z.output<typeof ProductCreateSchema>;

export const ProductUpdateSchema = ProductCreateSchema.partial();
export type ProductUpdateInput = z.input<typeof ProductUpdateSchema>;

export const ProductListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  category_id: z.string().uuid().optional(),
  is_active: z
    .union([z.literal("true"), z.literal("false"), z.boolean()])
    .transform((v) => (typeof v === "boolean" ? v : v === "true"))
    .optional(),
  q: z.string().trim().min(1).max(120).optional(),
});
export type ProductListQuery = z.input<typeof ProductListQuerySchema>;

export const PRODUCT_LIMITS = {
  PRICE_MIN,
  PRICE_MAX,
  NAME_MIN,
  NAME_MAX,
  DESC_MAX,
  STOCK_MIN,
  STOCK_MAX,
  IMAGES_MAX,
} as const;
