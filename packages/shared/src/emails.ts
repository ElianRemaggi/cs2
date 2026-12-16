import type { OrderStatus } from "./checkout.ts";
import { ORDER_STATUS_LABELS } from "./checkout.ts";

/** Emails automáticos al cliente. READY es "enviada" o "lista para retirar", según la entrega. */
export const EMAIL_KINDS = ["RECEIVED", "PAID", "READY"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export const emailKindLabel = (kind: EmailKind, pickup: boolean) =>
  ({ RECEIVED: "Pedido recibido", PAID: "Pago confirmado", READY: pickup ? "Listo para retirar" : "Enviado" })[kind];

/** Estado del pedido como lo lee el cliente: si lo retira, "enviado" es "listo para retirar". */
export const orderStatusLabel = (status: OrderStatus, pickup: boolean) =>
  pickup && status === "SHIPPED" ? "Listo para retirar" : ORDER_STATUS_LABELS[status];
