import { Router } from "express";
import { validSignature, syncPayment } from "../services/mercadopago";

export const webhooksRouter = Router();

/**
 * Notificaciones de Mercado Pago. Se responde 200 rápido; el estado real se consulta
 * siempre a la API de MP con nuestro token, así que un aviso falso no puede marcar nada como pagado.
 */
webhooksRouter.post("/mercadopago", async (req, res) => {
  const type = (req.query.type ?? req.query.topic ?? req.body?.type) as string | undefined;
  const dataId = String(req.query["data.id"] ?? req.body?.data?.id ?? "");
  if (type !== "payment" || !dataId) return void res.sendStatus(200);
  if (!validSignature(req.get("x-signature"), req.get("x-request-id"), dataId)) {
    console.warn("Webhook de Mercado Pago con firma inválida");
    return void res.sendStatus(401);
  }
  try {
    await syncPayment(dataId);
    res.sendStatus(200);
  } catch (err) {
    console.error("Webhook de Mercado Pago:", err);
    res.sendStatus(500); // MP reintenta
  }
});
