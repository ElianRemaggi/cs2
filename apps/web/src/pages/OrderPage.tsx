import { useParams, useSearchParams } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ZONE_LABELS } from "@remeras/shared";
import { api, money } from "../lib/api";
import { formatAddress, formatDate, type TrackedOrder } from "../lib/orders";
import { StatusBadge } from "../components/StatusBadge";

/** Seguimiento del pedido. Es también la página a la que vuelve Mercado Pago. */
export function OrderPage() {
  const { token = "" } = useParams();
  const [params] = useSearchParams();
  const paymentId = params.get("payment_id") ?? params.get("collection_id");
  const mpStatus = params.get("status") ?? params.get("collection_status");
  const order = useQuery({
    queryKey: ["order", token],
    queryFn: () => api<TrackedOrder>(`/orders/track/${encodeURIComponent(token)}${paymentId ? `?payment_id=${encodeURIComponent(paymentId)}` : ""}`),
    // Mientras el pago esté en proceso, se vuelve a consultar
    refetchInterval: (q) => (q.state.data?.status === "PENDING_PAYMENT" && paymentId ? 5000 : false),
  });
  const pay = useMutation({
    mutationFn: () => api<{ paymentUrl: string }>(`/orders/track/${encodeURIComponent(token)}/pay`, { method: "POST" }),
    onSuccess: ({ paymentUrl }) => window.location.assign(paymentUrl),
  });

  if (order.isLoading) return <p className="text-zinc-400">Cargando pedido…</p>;
  if (!order.data) return <p className="text-zinc-400">No encontramos este pedido. Revisá el link.</p>;
  const o = order.data;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Pedido #{o.id}</h1>
          <StatusBadge status={o.status} pickup={!o.shipping.address} />
        </div>
        <p className="text-sm text-zinc-400">Hecho el {formatDate(o.createdAt)} por {o.customerName}. Guardá este link para seguir tu pedido.</p>
      </div>

      {o.status === "PENDING_PAYMENT" && (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          {mpStatus === "rejected" || mpStatus === "failure" ? (
            <p>El pago no se aprobó. Podés intentarlo de nuevo con otro medio.</p>
          ) : paymentId ? (
            <p>Estamos esperando la confirmación de Mercado Pago. Esta página se actualiza sola.</p>
          ) : o.canPay ? (
            <p>Tu pedido está reservado: falta el pago.</p>
          ) : (
            <p>Recibimos tu pedido. Te vamos a contactar para coordinar el pago.</p>
          )}
          {o.canPay && (
            <button onClick={() => pay.mutate()} disabled={pay.isPending} className="rounded bg-accent px-4 py-2 font-semibold text-zinc-950 disabled:opacity-50">
              {pay.isPending ? "Abriendo Mercado Pago…" : "Pagar con Mercado Pago"}
            </button>
          )}
          {pay.error && <p className="text-red-400">{pay.error.message}</p>}
        </div>
      )}
      {o.status === "PAID" && <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-4 text-sm">¡Pago recibido! Ya estamos preparando tus remeras.</p>}
      {o.trackingCode && <p className="text-sm">Código de seguimiento del envío: <strong>{o.trackingCode}</strong></p>}

      <ul className="space-y-2">
        {o.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 rounded-lg border border-zinc-800 p-3 text-sm">
            <span className="h-10 w-10 shrink-0 rounded-full border border-zinc-700" style={{ backgroundColor: item.design.color }} />
            <div className="flex-1">
              <p className="font-medium">{item.quantity} × {item.product.name} · talle {item.size}</p>
              <p className="text-zinc-400">
                {item.design.layers.length} sticker{item.design.layers.length === 1 ? "" : "s"} en {[...new Set(item.design.layers.map((l) => ZONE_LABELS[l.zone].toLowerCase()))].join(", ")}
              </p>
            </div>
            <span>{money(item.price.total)}</span>
          </li>
        ))}
      </ul>

      <div className="space-y-1 rounded-lg border border-zinc-800 p-4 text-sm">
        <div className="flex justify-between text-zinc-400"><span>Prendas</span><span>{money(o.itemsTotal)}</span></div>
        <div className="flex justify-between text-zinc-400">
          <span>{o.shipping.name}{o.shipping.address ? ` — ${formatAddress(o.shipping.address)}` : ""}</span>
          <span>{o.shippingCost ? money(o.shippingCost) : "Gratis"}</span>
        </div>
        <div className="flex justify-between border-t border-zinc-800 pt-1 text-base font-semibold"><span>Total</span><span>{money(o.total)}</span></div>
      </div>
    </div>
  );
}
