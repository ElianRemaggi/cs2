/**
 * Emails al cliente por Resend. Cada aviso se anota en order_emails y se manda desde ahí:
 * si Resend falla se reintenta solo, y nunca sale dos veces el mismo aviso.
 */
import { createHash } from "node:crypto";
import { designSchema, type EmailKind, type PriceBreakdown, type ProductColor } from "@remeras/shared";
import { env } from "../env";
import { prisma } from "../db";
import { mpEnabled } from "./mercadopago";
import { renderEmail } from "./email-templates";

const MAX_ATTEMPTS = 8;
const RETRY_EVERY_MS = 30_000;

export const emailsEnabled = () => !!env.RESEND_API_KEY && !!env.EMAIL_FROM;

/** Error que no se arregla reintentando (p. ej. dirección inválida). */
class PermanentError extends Error {}

async function send(message: { to: string; subject: string; html: string; text: string }, key: string) {
  const body = JSON.stringify({ from: env.EMAIL_FROM, ...(env.EMAIL_REPLY_TO ? { reply_to: env.EMAIL_REPLY_TO } : {}), ...message, to: [message.to] });
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 12);
  const res = await fetch(`${env.RESEND_API_URL}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `${key}-${hash}` },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) return;
  const detail = (await res.json().catch(() => ({}))) as { message?: string };
  const message_ = `Resend ${res.status}: ${detail.message ?? res.statusText}`.slice(0, 300);
  throw res.status === 400 || res.status === 422 ? new PermanentError(message_) : new Error(message_);
}

export async function pickupInfo() {
  const setting = await prisma.setting.findUnique({ where: { key: "pickupInfo" } });
  return typeof setting?.value === "string" ? setting.value : "";
}

async function compose(orderId: number, kind: EmailKind) {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { items: { orderBy: { id: "asc" }, include: { product: { select: { name: true, colors: true } } } } },
  });
  const shipping = order.shipping as { name: string; address?: unknown };
  const message = renderEmail(kind, {
    ...order,
    shippingName: shipping.name,
    pickup: !shipping.address,
    items: order.items.map((i) => {
      const { color } = designSchema.parse(i.design);
      const named = (i.product.colors as ProductColor[]).find((c) => c.hex.toLowerCase() === color.toLowerCase());
      return { name: i.product.name, size: i.size, color: named?.name ?? color, quantity: i.quantity, total: (i.price as unknown as PriceBreakdown).total };
    }),
  }, { publicUrl: env.PUBLIC_URL, canPay: mpEnabled(), pickupInfo: await pickupInfo(), canReply: !!env.EMAIL_REPLY_TO });
  return { to: order.email, ...message };
}

/** Manda los pendientes. Puede llamarse a la vez desde varios lados: cada email lo toma uno solo. */
export async function sendPendingEmails() {
  if (!emailsEnabled()) return;
  const pending = await prisma.orderEmail.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: new Date() } }, orderBy: { id: "asc" }, take: 20 });
  for (const row of pending) {
    const attempts = row.attempts + 1;
    const wait = Math.min(120, 2 ** row.attempts) * 60_000;
    const { count } = await prisma.orderEmail.updateMany({
      where: { id: row.id, status: "PENDING", attempts: row.attempts },
      data: { attempts, nextAttemptAt: new Date(Date.now() + wait) },
    });
    if (!count) continue;
    try {
      await send(await compose(row.orderId, row.kind), `pedido-${row.orderId}-${row.kind}-${row.round}`);
      await prisma.orderEmail.update({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date(), error: null } });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      console.error(`Email ${row.kind} del pedido #${row.orderId} (intento ${attempts}): ${error}`);
      const failed = err instanceof PermanentError || attempts >= MAX_ATTEMPTS;
      await prisma.orderEmail.update({ where: { id: row.id }, data: { error, ...(failed ? { status: "FAILED" } : {}) } });
    }
  }
}

const sendSoon = () => void sendPendingEmails().catch((err) => console.error("Emails:", err));

/** Anota el aviso (una sola vez por pedido) y lo manda en segundo plano. Nunca hace fallar al que llama. */
export async function queueEmail(orderId: number, kind: EmailKind) {
  // Sin configurar no se anota: si no, al activar los emails saldrían de golpe todos los viejos
  if (!emailsEnabled()) return;
  try {
    await prisma.orderEmail.createMany({ data: [{ orderId, kind }], skipDuplicates: true });
    sendSoon();
  } catch (err) {
    console.error(`No se pudo anotar el email ${kind} del pedido #${orderId}:`, err);
  }
}

/** Envío o reenvío a mano desde el admin. */
export async function resendEmail(orderId: number, kind: EmailKind) {
  await prisma.orderEmail.upsert({
    where: { orderId_kind: { orderId, kind } },
    create: { orderId, kind },
    update: { status: "PENDING", attempts: 0, error: null, nextAttemptAt: new Date(), round: { increment: 1 } },
  });
  await sendPendingEmails();
}

export function startEmailLoop() {
  if (!emailsEnabled()) return console.log("Emails desactivados: faltan RESEND_API_KEY o EMAIL_FROM");
  sendSoon();
  setInterval(sendSoon, RETRY_EVERY_MS).unref();
}
