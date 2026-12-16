/** Textos y diseño de los emails. El HTML va con tablas y estilos en línea: es lo que entienden los clientes de correo. */
import type { EmailKind } from "@remeras/shared";

export type EmailOrder = {
  id: number;
  customerName: string;
  trackingToken: string;
  trackingCode: string | null;
  itemsTotal: number;
  shippingCost: number;
  total: number;
  shippingName: string;
  pickup: boolean;
  items: { name: string; size: string; color: string; quantity: number; total: number }[];
};
export type EmailContext = {
  publicUrl: string;
  /** Se puede pagar online desde el link del pedido */
  canPay: boolean;
  /** Dirección y horarios de retiro, cargados en el admin */
  pickupInfo: string;
  /** Hay una casilla que recibe las respuestas */
  canReply: boolean;
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (value: number) => `$ ${value.toLocaleString("es-AR")}`;

/**
 * Cualquiera puede cargar un email ajeno en el checkout: del texto libre del cliente solo se usa la
 * primera palabra del nombre, para que la tienda no sirva para mandarle links o mensajes a otra persona.
 */
const firstName = (name: string) => name.trim().match(/^[\p{L}'’-]{2,20}(?=\s|$)/u)?.[0] ?? "";

export function renderEmail(kind: EmailKind, order: EmailOrder, ctx: EmailContext) {
  const url = `${ctx.publicUrl.replace(/\/$/, "")}/pedido/${order.trackingToken}`;
  const name = firstName(order.customerName);
  const hello = name ? `Hola, ${name}.` : "Hola.";
  const content: { subject: string; title: string; paragraphs: string[]; button: string } = {
    RECEIVED: {
      subject: `Recibimos tu pedido #${order.id}`,
      title: "¡Recibimos tu pedido!",
      paragraphs: ctx.canPay
        ? [`${hello} Ya tenemos tu pedido #${order.id}.`, "Si todavía no pagaste, podés hacerlo desde el botón. Empezamos a hacerlo cuando se acredita el pago."]
        : [`${hello} Ya tenemos tu pedido #${order.id}.`, "Te vamos a contactar para coordinar el pago. Empezamos a hacerlo apenas lo recibimos."],
      button: ctx.canPay ? "Ver o pagar mi pedido" : "Ver mi pedido",
    },
    PAID: {
      subject: `Confirmamos el pago de tu pedido #${order.id}`,
      title: "¡Pago confirmado!",
      paragraphs: [`${hello} Recibimos el pago de tu pedido #${order.id} y ya lo estamos preparando.`,
        order.pickup ? "Te escribimos de nuevo cuando esté listo para retirar." : "Te escribimos de nuevo cuando lo enviemos."],
      button: "Seguir mi pedido",
    },
    READY: order.pickup
      ? {
          subject: `Tu pedido #${order.id} está listo para retirar`,
          title: "¡Está listo para retirar!",
          paragraphs: [`${hello} Terminamos tu pedido #${order.id}.`, ctx.pickupInfo || "Te vamos a contactar para coordinar el retiro."],
          button: "Ver mi pedido",
        }
      : {
          subject: `Enviamos tu pedido #${order.id}`,
          title: "¡Tu pedido está en camino!",
          paragraphs: [`${hello} Ya enviamos tu pedido #${order.id}.`, ...(order.trackingCode ? [`Código de seguimiento: ${order.trackingCode}`] : [])],
          button: "Ver mi pedido",
        },
  }[kind];
  const footer = ctx.canReply ? "¿Alguna duda? Respondé este email." : "Este email es automático y no recibe respuestas.";

  const row = (left: string, right: string, style = "") =>
    `<tr><td style="padding:8px 0;border-top:1px solid #e4e4e7;${style}">${left}</td><td align="right" style="padding:8px 0 8px 12px;border-top:1px solid #e4e4e7;white-space:nowrap;vertical-align:top;${style}">${right}</td></tr>`;
  const items = order.items.map((i) => row(`${i.quantity} × ${escape(i.name)}<br><span style="color:#71717a;font-size:13px">Talle ${escape(i.size)} · ${escape(i.color)}</span>`, money(i.total))).join("");
  const shipping = order.shippingCost ? money(order.shippingCost) : "Gratis";

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(content.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;font-size:15px;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#09090b;padding:18px 28px;font-size:18px;font-weight:bold;color:#ffffff">Remeras <span style="color:#f5a524">CS2</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">${escape(content.title)}</h1>
${content.paragraphs.map((p) => `<p style="margin:0 0 12px">${escape(p).replace(/\n/g, "<br>")}</p>`).join("\n")}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 28px"><tr><td style="background:#f5a524;border-radius:8px"><a href="${escape(url)}" style="display:inline-block;padding:12px 22px;color:#09090b;font-weight:bold;text-decoration:none">${content.button}</a></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">
${items}
${row(escape(order.shippingName), shipping, "color:#71717a")}
${row("Total", money(order.total), "font-weight:bold;font-size:16px")}
</table>
</td></tr>
<tr><td style="padding:0 28px 24px;font-size:12px;color:#71717a">${footer}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    content.title, "", ...content.paragraphs, "", `${content.button}: ${url}`, "",
    ...order.items.map((i) => `${i.quantity} x ${i.name}, talle ${i.size}, ${i.color}: ${money(i.total)}`),
    `${order.shippingName}: ${shipping}`, `Total: ${money(order.total)}`, "", footer,
  ].join("\n");
  return { subject: content.subject, html, text };
}
