import { z } from "zod";

export const CartAddItemSchema = z.object({
  product_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(999).default(1),
});
export type CartAddItemInput = z.input<typeof CartAddItemSchema>;

export const CartUpdateItemSchema = z.object({
  quantity: z.number().int().min(1).max(999),
});
export type CartUpdateItemInput = z.input<typeof CartUpdateItemSchema>;
