/**
 * Mercado Pago Checkout Pro por API REST (sin SDK).
 * - createPreference: arma el pago del pedido y devuelve el link (init_point).
 * - syncPayment: consulta un pago y, si está aprobado por el total exacto, marca el pedido como pagado.
 * Lo usan el webhook y la vuelta del cliente a la tienda (por si el webhook se demora).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env";
import { prisma, type Order } from "../db";
import { onOrderPaid } from "./orders";

const API = "https://api.mercadopago.com";

export const mpEnabled = () => !!env.MP_ACCESS_TOKEN;

async function mp<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, "Content-Type": "application/json", ...init?.headers },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Pago ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
  return body as T;
}

type OrderWithItems = Order & { items: { quantity: number; unitPrice: number; size: string; product: { name: string } }[] };

export async function createPreference(order: OrderWithItems) {
  const back = `${env.PUBLIC_URL}/pedido/${order.trackingToken}`;
  const isHttps = env.PUBLIC_URL.startsWith("https://");
  const preference = await mp<{ id: string; init_point: string }>("/checkout/preferences", {
    method: "POST",
    headers: { "X-Idempotency-Key": `order-${order.id}` },
    body: JSON.stringify({
      external_reference: String(order.id),
      items: [
        ...order.items.map((item) => ({
          title: `${item.product.name} talle ${item.size} (personalizada)`,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          currency_id: "ARS",
        })),
        ...(order.shippingCost ? [{ title: "Envío", quantity: 1, unit_price: order.shippingCost, currency_id: "ARS" }] : []),
      ],
      payer: { name: order.customerName, email: order.email },
      back_urls: { success: back, pending: back, failure: back },
      // Mercado Pago solo acepta auto_return y notificaciones con URLs públicas https
      ...(isHttps ? { auto_return: "approved", notification_url: `${env.PUBLIC_URL}/api/webhooks/mercadopago` } : {}),
      statement_descriptor: "REMERAS CS2",
    }),
  });
  await prisma.order.update({ where: { id: order.id }, data: { mpPreferenceId: preference.id } });
  return preference.init_point;
}

type Payment = { id: number; status: string; external_reference: string | null; transaction_amount: number; currency_id: string };

export async function syncPayment(paymentId: string) {
  if (!mpEnabled() || !/^\d{1,20}$/.test(paymentId)) return;
  const payment = await mp<Payment>(`/v1/payments/${paymentId}`);
  const orderId = Number(payment.external_reference);
  if (!Number.isInteger(orderId)) return;
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return;
  if (payment.status !== "approved") {
    if (!order.mpPaymentId) await prisma.order.update({ where: { id: order.id }, data: { mpPaymentId: String(payment.id) } });
    return;
  }
  if (payment.currency_id !== "ARS" || Math.round(payment.transaction_amount) !== order.total) {
    console.error(`Pago ${payment.id} del pedido #${order.id}: monto ${payment.transaction_amount} no coincide con ${order.total}`);
    return;
  }
  // Solo el primer aviso cambia el estado (webhook y vuelta del cliente pueden llegar juntos)
  const { count } = await prisma.order.updateMany({
    where: { id: order.id, status: "PENDING_PAYMENT" },
    data: { status: "PAID", paidAt: new Date(), mpPaymentId: String(payment.id) },
  });
  if (count) await onOrderPaid(order.id);
}

/**
 * Verifica la firma x-signature de una notificación: HMAC-SHA256 de
 * "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" con la clave secreta del webhook.
 */
export function validSignature(signature: string | undefined, requestId: string | undefined, dataId: string) {
  if (!env.MP_WEBHOOK_SECRET) return true; // sin clave configurada no se puede verificar; syncPayment igual consulta a MP
  if (!signature) return false;
  const parts = Object.fromEntries(signature.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${dataId.toLowerCase()};${requestId ? `request-id:${requestId};` : ""}ts:${parts.ts};`;
  const expected = createHmac("sha256", env.MP_WEBHOOK_SECRET).update(manifest).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
