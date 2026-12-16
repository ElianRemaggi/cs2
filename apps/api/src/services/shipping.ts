import { z } from "zod";
import { shippingOptionSchema, type ShippingOption } from "@remeras/shared";
import { prisma } from "../db";

/** Tarifas de ejemplo: se usan hasta que se guardan otras desde el admin (y luego por la cotización de Andreani). */
export const DEFAULT_SHIPPING: ShippingOption[] = [
  { id: "pickup", name: "Retiro en el taller", description: "Te avisamos por email cuando esté lista", price: 0, needsAddress: false },
  { id: "caba", name: "Envío a CABA", price: 4500, needsAddress: true },
  { id: "gba", name: "Envío a GBA", price: 6500, needsAddress: true },
  { id: "interior", name: "Envío al interior", price: 9500, needsAddress: true },
];

export async function shippingOptions(): Promise<ShippingOption[]> {
  const setting = await prisma.setting.findUnique({ where: { key: "shipping" } });
  const parsed = z.array(shippingOptionSchema).safeParse(setting?.value);
  return parsed.success && parsed.data.length ? parsed.data : DEFAULT_SHIPPING;
}
