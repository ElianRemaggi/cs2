import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { productUpdateSchema, shippingUpdateSchema, tierPricesSchema, type ProductColor, type ShippingOption } from "@remeras/shared";
import { prisma } from "../db";
import { badRequest, conflict, notFound } from "../lib/http";
import { pickupInfo } from "../services/emails";
import { shippingOptions } from "../services/shipping";

/**
 * Productos, precios de impresión y envíos (montado detrás de requireAdmin).
 * Los pedidos ya hechos guardan su propio precio: nada de esto los modifica.
 */
export const adminStoreRouter = Router();

const listProducts = async () => {
  const rows = await prisma.product.findMany({
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { designs: { where: { isCatalog: true }, select: { published: true } } },
  });
  return rows.map(({ designs, ...p }) => ({ ...p, publishedDesigns: designs.filter((d) => d.published).length }));
};

adminStoreRouter.get("/products", async (_req, res) => {
  res.json(await listProducts());
});

adminStoreRouter.put("/products/:id", async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const data = productUpdateSchema.parse(req.body);
  const product = await prisma.product.findUnique({ where: { id }, include: { designs: { where: { isCatalog: true }, select: { name: true, data: true } } } });
  if (!product) throw notFound("Producto no encontrado");
  // Un diseño del catálogo con un color que ya no existe se vería en la tienda pero no se podría comprar
  const kept = new Set(data.colors.map((c) => c.hex.toLowerCase()));
  for (const color of product.colors as ProductColor[]) {
    if (kept.has(color.hex.toLowerCase())) continue;
    const using = product.designs.filter((d) => String((d.data as { color?: string }).color).toLowerCase() === color.hex.toLowerCase());
    if (using.length) throw conflict(`No se puede quitar el color ${color.name}: lo usan en el catálogo ${using.map((d) => `“${d.name}”`).join(", ")}`);
  }
  await prisma.product.update({ where: { id }, data });
  res.json(await listProducts());
});

adminStoreRouter.put("/print-tiers", async (req, res) => {
  const prices = tierPricesSchema.parse(req.body);
  const known = new Set((await prisma.printTier.findMany({ select: { code: true } })).map((t) => t.code));
  if (prices.some((p) => !known.has(p.code))) throw badRequest("Rango de impresión desconocido");
  await prisma.$transaction(prices.map(({ code, price }) => prisma.printTier.update({ where: { code }, data: { price } })));
  res.json(await prisma.printTier.findMany({ orderBy: { maxSideCm: "asc" }, select: { code: true, name: true, maxSideCm: true, price: true } }));
});

adminStoreRouter.put("/shipping-options", async (req, res) => {
  const input = shippingUpdateSchema.parse(req.body);
  const known = new Set((await shippingOptions()).map((o) => o.id));
  const value: ShippingOption[] = input.map((o) => ({ ...o, id: o.id && known.has(o.id) ? o.id : randomBytes(6).toString("hex") }));
  if (new Set(value.map((o) => o.id)).size !== value.length) throw badRequest("Hay opciones de entrega repetidas");
  await prisma.setting.upsert({ where: { key: "shipping" }, create: { key: "shipping", value }, update: { value } });
  res.json(await shippingOptions());
});

/** Dirección y horarios de retiro: van en el email de "listo para retirar". */
adminStoreRouter.get("/pickup-info", async (_req, res) => {
  res.json({ text: await pickupInfo() });
});

adminStoreRouter.put("/pickup-info", async (req, res) => {
  const { text } = z.object({ text: z.string().trim().max(500) }).parse(req.body);
  await prisma.setting.upsert({ where: { key: "pickupInfo" }, create: { key: "pickupInfo", value: text }, update: { value: text } });
  res.json({ text });
});
