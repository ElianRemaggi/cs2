import { randomBytes } from "node:crypto";
import {
  layerFits, priceItem, productColorSchema, productZonesSchema,
  type CheckoutInput, type Design, type PriceBreakdown,
} from "@remeras/shared";
import { z } from "zod";
import { prisma } from "../db";
import { badRequest, conflict } from "../lib/http";
import { queueEmail } from "./emails";
import { shippingOptions } from "./shipping";

type ProductRow = { colors: unknown; zones: unknown };

/** Problema que impide fabricar el diseño con este producto, o null si está bien. */
export function designProblem(design: Design, product: ProductRow, images: Set<string>): string | null {
  const colors = z.array(productColorSchema).parse(product.colors);
  const zones = productZonesSchema.parse(product.zones);
  if (!colors.some((c) => c.hex.toLowerCase() === design.color.toLowerCase())) return "color no disponible";
  if (!design.layers.length) return "la prenda no tiene ninguna imagen";
  for (const layer of design.layers) {
    const spec = zones[layer.zone];
    if (!spec) return "zona de impresión no disponible";
    if (!images.has(layer.imageId)) return "una de las imágenes ya no está disponible";
    if (!layerFits(layer, spec)) return "una imagen quedó fuera del área imprimible o es demasiado grande";
  }
  return null;
}

/** Ids de imágenes activas entre las pedidas. */
export async function activeImages(ids: string[]) {
  const rows = await prisma.sourceImage.findMany({ where: { id: { in: [...new Set(ids)] }, active: true }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}

/**
 * Valida el carrito contra la base (productos, colores, talles, zonas, imágenes, tamaños)
 * y recalcula todos los precios: nunca se confía en lo que manda el navegador.
 */
export async function quoteCheckout(input: CheckoutInput) {
  const productIds = [...new Set(input.items.map((i) => i.design.productId))];
  const [products, tiers, options] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: productIds }, active: true } }),
    prisma.printTier.findMany(),
    shippingOptions(),
  ]);
  const imageIds = [...new Set(input.items.flatMap((i) => i.design.layers.map((l) => l.imageId)))];
  const images = await activeImages(imageIds);

  const items = input.items.map((item, index) => {
    const n = index + 1;
    const product = products.find((p) => p.id === item.design.productId);
    if (!product) throw badRequest(`Ítem ${n}: el producto ya no está disponible`);
    const problem = designProblem(item.design, product, images);
    if (problem) throw badRequest(`Ítem ${n}: ${problem}`);
    if (!product.sizes.includes(item.size)) throw badRequest(`Ítem ${n}: talle no disponible`);
    const price: PriceBreakdown = priceItem(product.basePrice, item.design.layers, tiers, item.quantity, productZonesSchema.parse(product.zones));
    return { item, product, price };
  });

  const shipping = options.find((o) => o.id === input.shipping.optionId);
  if (!shipping) throw badRequest("Opción de envío no disponible");
  if (shipping.needsAddress && !input.shipping.address) throw badRequest("Falta la dirección de envío");

  const itemsTotal = items.reduce((sum, i) => sum + i.price.total, 0);
  return { items, shipping, itemsTotal, total: itemsTotal + shipping.price };
}

export async function createOrder(input: CheckoutInput) {
  const quote = await quoteCheckout(input);
  if (input.expectedTotal !== undefined && input.expectedTotal !== quote.total) {
    throw conflict(`Los precios cambiaron: el total ahora es $ ${quote.total.toLocaleString("es-AR")}. Revisalo y confirmá de nuevo.`);
  }
  return prisma.order.create({
    data: {
      trackingToken: randomBytes(18).toString("base64url"),
      customerName: input.customer.name,
      email: input.customer.email,
      phone: input.customer.phone,
      notes: input.notes || null,
      shipping: {
        optionId: quote.shipping.id,
        name: quote.shipping.name,
        ...(quote.shipping.needsAddress ? { address: input.shipping.address } : {}),
      },
      shippingCost: quote.shipping.price,
      itemsTotal: quote.itemsTotal,
      total: quote.total,
      items: {
        create: quote.items.map(({ item, product, price }) => ({
          productId: product.id,
          design: item.design,
          size: item.size,
          quantity: item.quantity,
          price: price as unknown as object,
          unitPrice: price.unit,
          zones: product.zones as object,
        })),
      },
    },
    include: { items: { include: { product: { select: { name: true } } } } },
  });
}

/** Se llama una sola vez cuando el pedido pasa a pagado. Las estampas se arman después, por tanda, desde el admin. */
export async function onOrderPaid(orderId: number) {
  console.log(`Pedido #${orderId} pagado`);
  await queueEmail(orderId, "PAID");
}
