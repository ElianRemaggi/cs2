import { rm } from "node:fs/promises";
import path from "node:path";
import { ZipArchive } from "archiver";
import { Router } from "express";
import { z } from "zod";
import { designSchema, printSettingsSchema, productZonesSchema, type ProductColor } from "@remeras/shared";
import { prisma } from "../db";
import { badRequest, conflict, notFound } from "../lib/http";
import { batchDir, printSettings } from "../services/print-batch";
import type { SheetInfo } from "../services/print-sheet";

/** Tandas de impresión. El router de admin ya exige sesión. */
export const adminPrintRouter = Router();

const idSchema = z.coerce.number().int().positive();
const PRINTABLE = ["PAID", "IN_PRODUCTION"] as const;

adminPrintRouter.get("/settings", async (_req, res) => {
  res.json(await printSettings());
});

adminPrintRouter.put("/settings", async (req, res) => {
  const value = printSettingsSchema.parse(req.body);
  await prisma.setting.upsert({ where: { key: "print" }, create: { key: "print", value }, update: { value } });
  res.json(value);
});

adminPrintRouter.get("/batches", async (_req, res) => {
  const batches = await prisma.printBatch.findMany({
    orderBy: { id: "desc" }, take: 30,
    include: { orders: { select: { orderId: true }, orderBy: { orderId: "asc" } }, _count: { select: { pieces: true } } },
  });
  res.json(batches.map((b) => ({
    id: b.id, status: b.status, progress: b.progress, createdAt: b.createdAt, orderIds: b.orders.map((o) => o.orderId),
    pieces: b._count.pieces, lengthCm: ((b.sheets ?? []) as SheetInfo[]).reduce((sum, s) => sum + s.lengthCm, 0),
  })));
});

const createSchema = z.object({
  orderIds: z.array(z.number().int().positive()).min(1, "Elegí al menos un pedido").max(100),
  /** Confirma volver a imprimir pedidos que ya están en otra tanda */
  reprint: z.boolean().default(false),
});

adminPrintRouter.post("/batches", async (req, res) => {
  const input = createSchema.parse(req.body);
  const orderIds = [...new Set(input.orderIds)];
  const settings = await printSettings();
  const batch = await prisma.$transaction(async (tx) => {
    // Bloquea los pedidos: dos clics seguidos no pueden armar dos tandas iguales
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ANY(${orderIds}) ORDER BY id FOR UPDATE`;
    const orders = await tx.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, status: true, batches: { select: { batchId: true } } } });
    if (orders.length !== orderIds.length) throw notFound("Alguno de los pedidos ya no existe");
    const unpaid = orders.filter((o) => !PRINTABLE.some((s) => s === o.status));
    if (unpaid.length) throw badRequest(`Solo se imprimen pedidos pagados o en producción: revisá ${unpaid.map((o) => `#${o.id}`).join(", ")}`);
    const repeated = orders.filter((o) => o.batches.length);
    if (repeated.length && !input.reprint) throw conflict(`Ya están en otra tanda: ${repeated.map((o) => `#${o.id}`).join(", ")}`);
    return tx.printBatch.create({ data: { settings, orders: { create: orderIds.map((orderId) => ({ orderId })) } } });
  });
  res.status(201).json({ id: batch.id });
});

adminPrintRouter.get("/batches/:id", async (req, res) => {
  const batch = await prisma.printBatch.findUnique({
    where: { id: idSchema.parse(req.params.id) },
    include: {
      orders: {
        orderBy: { orderId: "asc" },
        include: { order: { select: { id: true, status: true, customerName: true, items: { orderBy: { id: "asc" }, include: { product: { select: { name: true, colors: true, zones: true } } } } } } },
      },
      pieces: { orderBy: { id: "asc" } },
    },
  });
  if (!batch) throw notFound("Tanda no encontrada");
  const { orders, pieces, ...data } = batch;
  res.json({
    ...data,
    sheets: batch.sheets ?? [],
    orders: orders.map(({ order }) => ({
      id: order.id, status: order.status, customerName: order.customerName,
      items: order.items.map((item, index) => {
        const { color } = designSchema.parse(item.design);
        const named = (item.product.colors as ProductColor[]).find((c) => c.hex.toLowerCase() === color.toLowerCase());
        return {
          id: item.id, number: index + 1, productName: item.product.name, size: item.size, quantity: item.quantity,
          color, colorName: named?.name ?? color,
          zones: productZonesSchema.parse(item.zones ?? item.product.zones),
          pieces: pieces.filter((p) => p.orderItemId === item.id).map(({ batchId: _b, orderItemId: _o, ...piece }) => piece),
        };
      }),
    })),
  });
});

adminPrintRouter.post("/batches/:id/retry", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { count } = await prisma.printBatch.updateMany({ where: { id, status: "FAILED" }, data: { status: "PENDING", progress: 0, error: null, finishedAt: null } });
  if (!count) throw conflict("Solo se puede reintentar una tanda con error");
  res.json({ ok: true });
});

/** Pasa a "en producción" los pedidos de la tanda que están pagados; los demás quedan como están. */
adminPrintRouter.post("/batches/:id/in-production", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const batch = await prisma.printBatch.findUnique({ where: { id }, select: { status: true } });
  if (!batch) throw notFound("Tanda no encontrada");
  if (batch.status !== "READY") throw conflict("La tanda todavía no está lista");
  const { count } = await prisma.order.updateMany({ where: { status: "PAID", batches: { some: { batchId: id } } }, data: { status: "IN_PRODUCTION" } });
  res.json({ updated: count });
});

adminPrintRouter.delete("/batches/:id", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { count } = await prisma.printBatch.deleteMany({ where: { id, status: { not: "PROCESSING" } } });
  if (!count) throw conflict("La tanda no existe o se está procesando");
  await rm(batchDir(id), { recursive: true, force: true });
  res.sendStatus(204);
});

async function readyBatch(rawId: unknown) {
  const batch = await prisma.printBatch.findUnique({ where: { id: idSchema.parse(rawId) }, include: { pieces: { orderBy: { id: "asc" } } } });
  if (!batch || batch.status !== "READY") throw notFound("La tanda no está lista");
  return { ...batch, sheets: batch.sheets as SheetInfo[] };
}

/** Plancha (PNG) o su vista previa (?preview=1). */
adminPrintRouter.get("/batches/:id/sheets/:number", async (req, res) => {
  const batch = await readyBatch(req.params.id);
  const sheet = batch.sheets[idSchema.parse(req.params.number) - 1];
  if (!sheet) throw notFound("Plancha no encontrada");
  res.setHeader("Cache-Control", "private, no-cache");
  if (req.query.preview) return void res.sendFile(path.join(batchDir(batch.id), sheet.preview));
  res.download(path.join(batchDir(batch.id), sheet.file), `tanda-${batch.id}-${sheet.file.replace(".png", "")}-${sheet.widthCm}x${sheet.lengthCm}cm.png`);
});

/** Miniatura de una pieza. */
adminPrintRouter.get("/batches/:id/pieces/:pieceId", async (req, res) => {
  const batch = await readyBatch(req.params.id);
  const piece = batch.pieces.find((p) => p.id === idSchema.parse(req.params.pieceId));
  if (!piece) throw notFound("Pieza no encontrada");
  res.setHeader("Cache-Control", "private, no-cache");
  res.sendFile(path.join(batchDir(batch.id), `pieza-${piece.id}.webp`));
});

/** Todo junto: planchas y piezas sueltas. Los PNG ya están comprimidos, así que el ZIP solo los agrupa. */
adminPrintRouter.get("/batches/:id/zip", async (req, res) => {
  const batch = await readyBatch(req.params.id);
  const zip = new ZipArchive({ store: true });
  res.attachment(`tanda-${batch.id}.zip`);
  zip.on("error", (err) => res.destroy(err));
  res.on("close", () => { if (!res.writableFinished) zip.abort(); });
  zip.pipe(res);
  for (const s of batch.sheets) zip.file(path.join(batchDir(batch.id), s.file), { name: s.file });
  for (const p of batch.pieces) zip.file(path.join(batchDir(batch.id), p.file), { name: `piezas/${p.file.replace(/\.png$/, p.copies > 1 ? `-x${p.copies}.png` : ".png")}` });
  await zip.finalize();
});
