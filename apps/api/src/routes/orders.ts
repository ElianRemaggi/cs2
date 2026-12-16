import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { checkoutSchema } from "@remeras/shared";
import { prisma } from "../db";
import { notFound } from "../lib/http";
import { queueEmail } from "../services/emails";
import { createOrder } from "../services/orders";
import { shippingOptions } from "../services/shipping";
import { createPreference, mpEnabled, syncPayment } from "../services/mercadopago";

export const ordersRouter = Router();

const checkoutLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Demasiados pedidos seguidos, probá en unos minutos" },
});

ordersRouter.get("/shipping-options", async (_req, res) => {
  res.json(await shippingOptions());
});

ordersRouter.get("/checkout/config", (_req, res) => {
  res.json({ mercadoPago: mpEnabled() });
});

ordersRouter.post("/orders", checkoutLimiter, async (req, res) => {
  const input = checkoutSchema.parse(req.body);
  const order = await createOrder(input);
  await queueEmail(order.id, "RECEIVED");
  let paymentUrl: string | null = null;
  if (mpEnabled()) {
    try {
      paymentUrl = await createPreference(order);
    } catch (err) {
      // El pedido queda creado y pendiente: el cliente puede reintentar el pago desde su seguimiento
      console.error(`No se pudo crear el pago del pedido #${order.id}:`, err);
    }
  }
  res.status(201).json({ id: order.id, trackingToken: order.trackingToken, total: order.total, paymentUrl });
});

const trackSchema = z.object({ payment_id: z.string().max(30).optional() });

/** Seguimiento público por token. Al volver de Mercado Pago trae payment_id: se verifica en el momento. */
ordersRouter.get("/orders/track/:token", async (req, res) => {
  const { payment_id } = trackSchema.parse(req.query);
  const token = z.string().min(10).max(60).parse(req.params.token);
  if (payment_id) await syncPayment(payment_id).catch((err) => console.error("syncPayment:", err));
  const order = await prisma.order.findUnique({
    where: { trackingToken: token },
    include: { items: { include: { product: { select: { name: true, slug: true, modelUrl: true, zones: true } } } } },
  });
  if (!order) throw notFound("Pedido no encontrado");
  res.json({
    id: order.id,
    status: order.status,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    customerName: order.customerName,
    shipping: order.shipping,
    shippingCost: order.shippingCost,
    itemsTotal: order.itemsTotal,
    total: order.total,
    trackingCode: order.trackingCode,
    canPay: mpEnabled() && order.status === "PENDING_PAYMENT",
    items: order.items.map((i) => ({
      id: i.id, product: i.product, design: i.design, size: i.size, quantity: i.quantity, unitPrice: i.unitPrice, price: i.price,
    })),
  });
});

/** Reintentar el pago de un pedido pendiente. */
ordersRouter.post("/orders/track/:token/pay", checkoutLimiter, async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { trackingToken: z.string().min(10).max(60).parse(req.params.token) },
    include: { items: { include: { product: { select: { name: true } } } } },
  });
  if (!order || order.status !== "PENDING_PAYMENT" || !mpEnabled()) throw notFound("No hay un pago pendiente para este pedido");
  res.json({ paymentUrl: await createPreference(order) });
});
