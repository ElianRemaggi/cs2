import { z } from "zod";
import { designSchema } from "./design.ts";

export const MAX_CART_ITEMS = 10;
export const MAX_QUANTITY = 20;

/** Opción de entrega con tarifa fija (hasta integrar Andreani). */
export const shippingOptionSchema = z.object({
  id: z.string().min(1).max(30),
  name: z.string().min(1).max(60),
  description: z.string().max(200).optional(),
  price: z.number().int().nonnegative(),
  needsAddress: z.boolean(),
});
export type ShippingOption = z.infer<typeof shippingOptionSchema>;

export const cartItemSchema = z.object({
  design: designSchema,
  size: z.string().min(1).max(10),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
});
export type CartItemInput = z.infer<typeof cartItemSchema>;

export const addressSchema = z.object({
  street: z.string().trim().min(2).max(120),
  number: z.string().trim().min(1).max(10),
  apartment: z.string().trim().max(20).optional(),
  city: z.string().trim().min(2).max(80),
  province: z.string().trim().min(2).max(60),
  postalCode: z.string().trim().regex(/^[A-Za-z]?\d{4}[A-Za-z]{0,3}$/, "Código postal inválido"),
});
export type Address = z.infer<typeof addressSchema>;

export const checkoutSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(3, "Ingresá tu nombre y apellido").max(100),
    email: z.string().trim().toLowerCase().email("Email inválido").max(120),
    phone: z.string().trim().regex(/^[+\d][\d\s-]{7,20}$/, "Teléfono inválido"),
  }),
  shipping: z.object({
    optionId: z.string().min(1).max(30),
    address: addressSchema.optional(),
  }),
  notes: z.string().trim().max(500).optional(),
  /** Total que vio el cliente: si los precios cambiaron en el medio, se le avisa en vez de cobrarle otro */
  expectedTotal: z.number().int().nonnegative().optional(),
  items: z.array(cartItemSchema).min(1, "El carrito está vacío").max(MAX_CART_ITEMS),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const ORDER_STATUSES = ["PENDING_PAYMENT", "PAID", "IN_PRODUCTION", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Pendiente de pago",
  PAID: "Pagado",
  IN_PRODUCTION: "En producción",
  SHIPPED: "Enviado",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado",
};
