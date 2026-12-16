import { Router } from "express";
import { z } from "zod";
import { designSchema, EMAIL_KINDS, ORDER_STATUSES } from "@remeras/shared";
import { prisma, type Prisma } from "../db";
import { badRequest, notFound } from "../lib/http";
import { requireAdmin } from "../middleware/auth";
import { emailsEnabled, queueEmail, resendEmail } from "../services/emails";
import { onOrderPaid } from "../services/orders";
import { adminCatalogRouter } from "./admin-catalog";
import { adminPrintRouter } from "./admin-print";
import { adminStoreRouter } from "./admin-store";

export const adminRouter = Router();
adminRouter.use(requireAdmin);
adminRouter.use("/catalog", adminCatalogRouter);
adminRouter.use("/print", adminPrintRouter);
adminRouter.use("/store", adminStoreRouter);

const listSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

adminRouter.get("/orders", async (req, res) => {
  const { status, q, page } = listSchema.parse(req.query);
  const id = q && /^#?\d+$/.test(q) ? Number(q.replace("#", "")) : undefined;
  const where: Prisma.OrderWhereInput = {
    ...(status ? { status } : {}),
    ...(q ? { OR: [...(id ? [{ id }] : []), { customerName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const pageSize = 30;
  const [total, orders, counts] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { items: { select: { quantity: true } }, batches: { select: { batchId: true }, orderBy: { batchId: "asc" } } },
    }),
    prisma.order.groupBy({ by: ["status"], _count: true }),
  ]);
  res.json({
    total, page, pageSize,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    orders: orders.map((o) => ({
      id: o.id, status: o.status, createdAt: o.createdAt, customerName: o.customerName, email: o.email,
      total: o.total, shipping: o.shipping, units: o.items.reduce((s, i) => s + i.quantity, 0),
      batchIds: o.batches.map((b) => b.batchId),
    })),
  });
});

const idSchema = z.coerce.number().int().positive();

/** Detalle con todo lo necesario para imprimir: cada imagen con zona, tamaño, posición y rango. */
adminRouter.get("/orders/:id", async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: idSchema.parse(req.params.id) },
    include: {
      items: {
        include: { product: { select: { name: true, modelUrl: true, zones: true, colors: true } } },
        orderBy: { id: "asc" },
      },
      batches: { select: { batchId: true }, orderBy: { batchId: "asc" } },
      emails: { select: { kind: true, status: true, error: true, sentAt: true } },
    },
  });
  if (!order) throw notFound("Pedido no encontrado");
  const imageIds = [...new Set(order.items.flatMap((i) => designSchema.parse(i.design).layers.map((l) => l.imageId)))];
  const images = await prisma.sourceImage.findMany({
    where: { id: { in: imageIds } },
    select: { id: true, name: true, category: true, width: true, height: true },
  });
  const { batches, items, ...data } = order;
  res.json({
    ...data,
    batchIds: batches.map((b) => b.batchId),
    emailsEnabled: emailsEnabled(),
    // Las medidas se leen con las zonas que tenía el producto al comprar
    items: items.map((i) => ({ ...i, product: { ...i.product, zones: i.zones ?? i.product.zones } })),
    images,
  });
});

const updateSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  trackingCode: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

adminRouter.patch("/orders/:id", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const data = updateSchema.parse(req.body);
  const before = await prisma.order.findUnique({ where: { id }, select: { status: true, paidAt: true } });
  if (!before) throw notFound("Pedido no encontrado");
  // Marcar como pagado a mano (p. ej. transferencia) cuenta como pago
  const markPaid = data.status === "PAID" && before.status === "PENDING_PAYMENT";
  const order = await prisma.order.update({
    where: { id },
    data: { ...data, ...(markPaid && !before.paidAt ? { paidAt: new Date() } : {}) },
  });
  if (markPaid) await onOrderPaid(id);
  if (data.status === "SHIPPED" && before.status !== "SHIPPED") await queueEmail(id, "READY");
  res.json(order);
});

/** Manda (o vuelve a mandar) un aviso al cliente, si corresponde al estado del pedido. */
adminRouter.post("/orders/:id/emails", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { kind } = z.object({ kind: z.enum(EMAIL_KINDS) }).parse(req.body);
  if (!emailsEnabled()) throw badRequest("Los emails no están configurados");
  const order = await prisma.order.findUnique({ where: { id }, select: { status: true, paidAt: true } });
  if (!order) throw notFound("Pedido no encontrado");
  if (kind === "PAID" && !order.paidAt) throw badRequest("El pedido todavía no está pagado");
  if (kind === "READY" && order.status !== "SHIPPED" && order.status !== "DELIVERED") throw badRequest("El pedido todavía no se envió");
  await resendEmail(id, kind);
  res.json(await prisma.orderEmail.findUnique({ where: { orderId_kind: { orderId: id, kind } }, select: { kind: true, status: true, error: true, sentAt: true } }));
});
