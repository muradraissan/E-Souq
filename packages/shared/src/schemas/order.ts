import { z } from "zod";
import { GOVERNORATE_SLUGS } from "../constants/governorates";
import { PhoneInputSchema } from "./auth";

const StringField = (max: number) => z.string().trim().min(1).max(max);

export const ShippingAddressSchema = z.object({
  governorate: z.string().refine((s) => GOVERNORATE_SLUGS.includes(s), {
    message: "المحافظة غير صالحة",
  }),
  city: StringField(120),
  area: StringField(120),
  street: StringField(500),
  landmark: z.string().trim().max(500).optional(),
  phone: PhoneInputSchema,
});
export type ShippingAddressInput = z.input<typeof ShippingAddressSchema>;
export type ShippingAddressOutput = z.output<typeof ShippingAddressSchema>;

export const PaymentMethodSchema = z.enum(["cash_on_delivery", "zaincash", "kicard"]);
export type PaymentMethodInput = z.infer<typeof PaymentMethodSchema>;

// POST /orders body. Guest-checkout fields are required when no JWT is present.
// We can't know that here, so we keep them optional and the route handler
// enforces the conditional rule.
export const CheckoutSchema = z.object({
  guest_name: z.string().trim().min(2).max(120).optional(),
  guest_phone: PhoneInputSchema.optional(),
  shipping_address: ShippingAddressSchema,
  payment_method: PaymentMethodSchema,
  notes_to_merchant: z.string().trim().max(500).optional(),
});
export type CheckoutInput = z.input<typeof CheckoutSchema>;
export type CheckoutOutput = z.output<typeof CheckoutSchema>;

export const OrderTrackingQuerySchema = z.object({
  phone: PhoneInputSchema,
});
export type OrderTrackingQuery = z.input<typeof OrderTrackingQuerySchema>;

export const OrderCancelSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
