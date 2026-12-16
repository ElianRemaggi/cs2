import { lazy, Suspense, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  effectiveDpi, EMAIL_KINDS, emailKindLabel, ORDER_STATUSES, orderStatusLabel, printQuality, tierFor, ZONE_LABELS,
  type Design, type EmailKind, type OrderStatus, type PriceBreakdown, type ProductColor, type ProductZones,
} from "@remeras/shared";
import { api, imageUrl, money, type PrintTier } from "../lib/api";
import { useAdmin } from "../lib/admin";
import { formatAddress, formatDate, type OrderShipping } from "../lib/orders";
import { StatusBadge } from "../components/StatusBadge";
import { useImages } from "../lib/images";

const ShirtViewer = lazy(() => import("../components/ShirtViewer").then((m) => ({ default: m.ShirtViewer })));

type AdminOrder = {
  id: number;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  customerName: string;
  email: string;
  phone: string;
  notes: string | null;
  shipping: OrderShipping;
  shippingCost: number;
  itemsTotal: number;
  total: number;
  trackingCode: string | null;
  mpPaymentId: string | null;
  batchIds: number[];
  emailsEnabled: boolean;
  emails: { kind: EmailKind; status: "PENDING" | "SENT" | "FAILED"; error: string | null; sentAt: string | null }[];
  items: {
    id: number;
    design: Design;
    size: string;
    quantity: number;
    unitPrice: number;
    price: PriceBreakdown;
    product: { name: string; modelUrl: string | null; zones: ProductZones; colors: ProductColor[] };
  }[];
  images: { id: string; name: string; category: string; width: number | null; height: number | null }[];
};

/** wa.me necesita el número internacional: a los números argentinos sin prefijo se les agrega 549. */
function whatsappNumber(phone: string) {
  let digits = phone.replace(/\D/g, "").replace(/^0/, "");
  if (digits.startsWith("54")) return digits;
  // Formato local con 15 (12 dígitos: 11 15 4444-5555) → sin el 15. Se prueba cada largo de código de área.
  if (digits.length === 12) {
    const area = [2, 3, 4].find((n) => digits.slice(n, n + 2) === "15");
    if (area) digits = digits.slice(0, area) + digits.slice(area + 2);
  }
  return "549" + digits;
}

const QUALITY_LABEL = { ok: "OK", upscale: "Escalar con IA", low: "Baja" } as const;

export function AdminOrderPage() {
  const admin = useAdmin();
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const order = useQuery({ queryKey: ["admin-order", id], queryFn: () => api<AdminOrder>(`/admin/orders/${id}`), enabled: !!admin.data });
  const tiers = useQuery({ queryKey: ["print-tiers"], queryFn: () => api<PrintTier[]>("/print-tiers") });
  const [edit, setEdit] = useState<{ status?: OrderStatus; trackingCode?: string; notes?: string }>({});
  const save = useMutation({
    mutationFn: () => api(`/admin/orders/${id}`, { method: "PATCH", json: edit }),
    onSuccess: () => {
      setEdit({});
      queryClient.invalidateQueries({ queryKey: ["admin-order", id] });
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });
  const images = useImages(order.data?.items.flatMap((i) => i.design.layers.map((l) => l.imageId)) ?? []);

  if (admin.isLoading) return <p className="text-zinc-400">Cargando…</p>;
  if (!admin.data) return <Navigate to="/admin/login" replace />;
  if (order.isLoading) return <p className="text-zinc-400">Cargando pedido…</p>;
  if (!order.data) return <p className="text-zinc-400">Pedido no encontrado.</p>;
  const o = order.data;
  const meta = new Map(o.images.map((i) => [i.id, i]));
  const dirty = Object.keys(edit).length > 0;

  return (
    <div className="space-y-6">
      <Link to="/admin" className="text-sm text-zinc-400 hover:text-zinc-200">← Pedidos</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Pedido #{o.id}</h1>
        <StatusBadge status={o.status} pickup={!o.shipping.address} />
        <span className="text-sm text-zinc-400">{formatDate(o.createdAt)}{o.paidAt ? ` · pagado ${formatDate(o.paidAt)}` : ""}</span>
        {o.batchIds.map((b) => <Link key={b} to={`/admin/tandas/${b}`} className="text-sm text-accent underline">Tanda #{b}</Link>)}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <section className="space-y-1 rounded-lg border border-zinc-800 p-4 text-sm">
          <h2 className="mb-1 font-semibold">Cliente</h2>
          <p>{o.customerName}</p>
          <p><a className="text-accent underline" href={`mailto:${o.email}`}>{o.email}</a></p>
          <p><a className="text-accent underline" href={`https://wa.me/${whatsappNumber(o.phone)}`} target="_blank" rel="noreferrer">{o.phone}</a></p>
          {o.notes && <p className="pt-2 text-zinc-400">“{o.notes}”</p>}
        </section>
        <section className="space-y-1 rounded-lg border border-zinc-800 p-4 text-sm">
          <h2 className="mb-1 font-semibold">Entrega</h2>
          <p>{o.shipping.name}</p>
          {o.shipping.address && <p className="text-zinc-400">{formatAddress(o.shipping.address)}</p>}
          <p className="pt-2">Prendas {money(o.itemsTotal)} · Envío {money(o.shippingCost)}</p>
          <p className="font-semibold">Total {money(o.total)}</p>
          {o.mpPaymentId && <p className="text-xs text-zinc-500">Pago Mercado Pago {o.mpPaymentId}</p>}
        </section>
        <section className="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm">
          <h2 className="font-semibold">Gestión</h2>
          <label className="block space-y-1">
            <span className="text-zinc-400">Estado</span>
            <select value={edit.status ?? o.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as OrderStatus })}
              className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5">
              {ORDER_STATUSES.map((s) => <option key={s} value={s}>{orderStatusLabel(s, !o.shipping.address)}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-zinc-400">Código de seguimiento del envío</span>
            <input value={edit.trackingCode ?? o.trackingCode ?? ""} onChange={(e) => setEdit({ ...edit, trackingCode: e.target.value })}
              className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5" />
          </label>
          {o.status === "PENDING_PAYMENT" && (edit.status ?? o.status) === "PAID" && (
            <p className="text-xs text-amber-400">Vas a marcarlo como pagado a mano (p. ej. transferencia).</p>
          )}
          {o.emailsEnabled && o.status !== "SHIPPED" && edit.status === "SHIPPED" && (
            <p className="text-xs text-sky-300">
              Al guardar se le avisa por email{o.shipping.address && !(edit.trackingCode ?? o.trackingCode) ? ". Si tenés el código de seguimiento, cargalo antes: va en el email" : ""}.
            </p>
          )}
          <button disabled={!dirty || save.isPending} onClick={() => save.mutate()}
            className="rounded bg-accent px-3 py-1.5 font-semibold text-zinc-950 disabled:opacity-40">
            {save.isPending ? "Guardando…" : "Guardar"}
          </button>
          {save.error && <p className="text-red-400">{save.error.message}</p>}
        </section>
      </div>

      <OrderEmails order={o} />

      {o.items.map((item, index) => {
        const color = item.product.colors.find((c) => c.hex.toLowerCase() === item.design.color.toLowerCase());
        return (
          <section key={item.id} className="space-y-3 rounded-lg border border-zinc-800 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">
                Prenda {index + 1}: {item.quantity} × {item.product.name} · talle {item.size}
              </h2>
              <p className="flex items-center gap-2 text-sm">
                <span className="h-4 w-4 rounded-full border border-zinc-600" style={{ backgroundColor: item.design.color }} />
                {color?.name ?? item.design.color} · {money(item.unitPrice)} c/u
              </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
              <div className="h-80 overflow-hidden rounded border border-zinc-800">
                {item.product.modelUrl && (
                  <Suspense fallback={null}>
                    <ShirtViewer url={item.product.modelUrl} color={item.design.color} zones={item.product.zones}
                      showZones={false} layers={item.design.layers} images={images} />
                  </Suspense>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-zinc-400">
                    <tr><th className="py-1">Imagen</th><th>Zona</th><th>Tamaño</th><th>Posición (centro)</th><th>Rango</th><th>Original</th><th>Calidad</th></tr>
                  </thead>
                  <tbody>
                    {item.design.layers.map((layer) => {
                      const info = meta.get(layer.imageId);
                      const px = images.get(layer.imageId)?.naturalWidth ?? info?.width ?? undefined;
                      const tier = tiers.data && tierFor(layer, tiers.data, item.product.zones[layer.zone]);
                      const quality = px ? printQuality(px, layer.widthCm) : undefined;
                      return (
                        <tr key={layer.id} className="border-t border-zinc-800 align-top">
                          <td className="py-2">
                            <a href={imageUrl(layer.imageId)} target="_blank" rel="noreferrer" className="flex items-center gap-2" title="Abrir imagen original">
                              <img src={imageUrl(layer.imageId)} alt="" className="h-12 w-12 rounded bg-zinc-800 object-contain" />
                              <span className="max-w-48 text-xs">{info?.name ?? layer.imageId}</span>
                            </a>
                          </td>
                          <td>{ZONE_LABELS[layer.zone]}</td>
                          <td className="whitespace-nowrap">{layer.widthCm} × {layer.heightCm} cm{layer.rotation ? <span className="block text-xs text-zinc-400">rotada {layer.rotation}°</span> : null}</td>
                          <td className="whitespace-nowrap text-zinc-400">{layer.x} cm desde la izq.<br />{layer.y} cm desde arriba</td>
                          <td>{tier?.code ?? "—"}</td>
                          <td className="whitespace-nowrap text-zinc-400">{px ? `${px} px · ${Math.round(effectiveDpi(px, layer.widthCm))} dpi` : "—"}</td>
                          <td className={quality === "ok" ? "text-emerald-400" : quality === "upscale" ? "text-sky-400" : "text-amber-400"}>
                            {quality ? QUALITY_LABEL[quality] : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="pt-2 text-xs text-zinc-500">
                  Las posiciones se miden desde la esquina superior izquierda del área imprimible de cada zona
                  ({item.product.zones.front ? `frente ${item.product.zones.front.widthCm} × ${item.product.zones.front.heightCm} cm` : ""}).
                  Los archivos listos para imprimir se generan desde el panel: marcá el pedido y tocá “Armar plancha”.
                </p>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Avisos al cliente: cuáles salieron, y botón para mandarlos a mano. */
function OrderEmails({ order }: { order: AdminOrder }) {
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: (kind: EmailKind) => api(`/admin/orders/${order.id}/emails`, { method: "POST", json: { kind } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin-order"] }),
  });
  if (!order.emailsEnabled) {
    return <p className="text-sm text-zinc-500">Los emails al cliente están desactivados: falta configurar Resend.</p>;
  }
  const allowed: Record<EmailKind, boolean> = { RECEIVED: true, PAID: !!order.paidAt, READY: order.status === "SHIPPED" || order.status === "DELIVERED" };
  return (
    <section className="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm">
      <h2 className="font-semibold">Emails al cliente</h2>
      <ul className="space-y-1">
        {EMAIL_KINDS.map((kind) => {
          const email = order.emails.find((e) => e.kind === kind);
          return (
            <li key={kind} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="w-36">{emailKindLabel(kind, !order.shipping.address)}</span>
              <span className={email?.status === "SENT" ? "text-emerald-400" : email?.status === "FAILED" ? "text-red-400" : "text-zinc-400"}>
                {!email ? "No enviado" : email.status === "SENT" ? `Enviado ${formatDate(email.sentAt!)}` : email.status === "FAILED" ? "Falló" : "Pendiente, se reintenta solo"}
              </span>
              {allowed[kind] && (
                <button disabled={send.isPending} className="text-accent underline disabled:opacity-40"
                  onClick={() => confirm(`¿Mandar “${emailKindLabel(kind, !order.shipping.address)}” a ${order.email}?`) && send.mutate(kind)}>
                  {email ? "Reenviar" : "Enviar"}
                </button>
              )}
              {email?.error && email.status !== "SENT" && <span className="w-full text-xs text-red-400">{email.error}</span>}
            </li>
          );
        })}
      </ul>
      {send.error && <p className="text-red-400">{send.error.message}</p>}
    </section>
  );
}
