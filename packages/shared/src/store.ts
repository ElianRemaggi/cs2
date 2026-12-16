import { z } from "zod";
import { productColorSchema } from "./design.ts";

/** Datos de la tienda que se editan desde el admin. Los precios van en pesos enteros. */
const priceSchema = z.number("Ingresá un precio").int("Los precios van sin centavos").max(10_000_000, "Precio demasiado alto");
const unique = <T>(items: T[], key: (item: T) => string) => new Set(items.map((i) => key(i).toLowerCase())).size === items.length;

export const productUpdateSchema = z.object({
  name: z.string().trim().min(2, "El nombre es muy corto").max(60),
  description: z.string().trim().max(300).nullable().transform((v) => v || null),
  basePrice: priceSchema.min(1, "El precio tiene que ser mayor a cero"),
  sizes: z.array(z.string().trim().min(1, "Hay un talle vacío").max(10)).min(1, "Dejá al menos un talle").max(20)
    .refine((s) => unique(s, (x) => x), "Hay talles repetidos"),
  colors: z.array(productColorSchema.extend({ name: z.string().trim().min(1, "Hay un color sin nombre").max(40) }))
    .min(1, "Dejá al menos un color").max(40)
    .refine((c) => unique(c, (x) => x.hex) && unique(c, (x) => x.name), "Hay colores repetidos"),
  active: z.boolean(),
});
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

export const tierPricesSchema = z.array(z.object({ code: z.string().min(1).max(20), price: priceSchema.min(0, "El precio no puede ser negativo") })).min(1).max(20)
  .refine((t) => unique(t, (x) => x.code), "Hay rangos repetidos");

/** Opciones de entrega. Las nuevas llegan sin id y se lo pone el servidor. */
export const shippingUpdateSchema = z.array(z.object({
  id: z.string().min(1).max(30).optional(),
  name: z.string().trim().min(2, "Hay una opción de entrega sin nombre").max(60),
  description: z.string().trim().max(200).optional().transform((v) => v || undefined),
  price: priceSchema.min(0, "El precio no puede ser negativo"),
  needsAddress: z.boolean(),
})).min(1, "Dejá al menos una opción de entrega").max(20)
  .refine((o) => unique(o, (x) => x.name), "Hay opciones de entrega repetidas");
export type ShippingUpdate = z.input<typeof shippingUpdateSchema>;
