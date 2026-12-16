import { useDeferredValue, useState } from "react";
import { Link, useNavigate } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type OrderStatus } from "@remeras/shared";
import { api, money } from "../lib/api";
import { formatDate, type OrderShipping } from "../lib/orders";
import { printApi } from "../lib/print";
import { StatusBadge } from "./StatusBadge";

type OrderList = {
  total: number;
  page: number;
  pageSize: number;
  counts: Partial<Record<OrderStatus, number>>;
  orders: { id: number; status: OrderStatus; createdAt: string; customerName: string; email: string; total: number; shipping: OrderShipping; units: number; batchIds: number[] }[];
};

const PRINTABLE: readonly OrderStatus[] = ["PAID", "IN_PRODUCTION"];

export function AdminOrders() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  /** Pedidos marcados para imprimir (se conservan al cambiar de página o filtro) y sus tandas anteriores */
  const [selected, setSelected] = useState<ReadonlyMap<number, number[]>>(new Map());
  const createBatch = useMutation({
    mutationFn: (reprint: boolean) => printApi.create([...selected.keys()], reprint),
    onSuccess: ({ id }) => {
      for (const key of ["admin-orders", "print-batches"]) queryClient.invalidateQueries({ queryKey: [key] });
      navigate(`/admin/tandas/${id}`);
    },
  });
  function toggle(orders: { id: number; batchIds: number[] }[], on: boolean) {
    const next = new Map(selected);
    for (const o of orders) on ? next.set(o.id, o.batchIds) : next.delete(o.id);
    setSelected(next);
  }
  function startBatch() {
    const repeated = [...selected].filter(([, batches]) => batches.length).map(([id]) => `#${id}`);
    if (repeated.length && !confirm(`Estos pedidos ya están en otra tanda: ${repeated.join(", ")}. ¿Imprimirlos de nuevo?`)) return;
    createBatch.mutate(repeated.length > 0);
  }
  const [status, setStatus] = useState<OrderStatus | "">("PAID");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const query = useDeferredValue(q);
  const params = new URLSearchParams({ page: String(page), ...(status ? { status } : {}), ...(query ? { q: query } : {}) });
  const list = useQuery({
    queryKey: ["admin-orders", status, query, page],
    queryFn: () => api<OrderList>("/admin/orders?" + params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  const printable = list.data?.orders.filter((o) => PRINTABLE.includes(o.status)) ?? [];
  const chip = (value: OrderStatus | "", label: string, count?: number) => (
    <button
      key={value || "all"}
      onClick={() => { setStatus(value); setPage(1); }}
      className={`rounded-full border px-3 py-1 text-xs ${status === value ? "border-accent text-accent" : "border-zinc-700 text-zinc-300"}`}
    >
      {label}{count ? ` (${count})` : ""}
    </button>
  );

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Pedidos</h2>
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Buscar por #, nombre o email"
          className="w-64 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm" />
      </div>
      <div className="flex flex-wrap gap-2">
        {chip("", "Todos")}
        {ORDER_STATUSES.map((s) => chip(s, ORDER_STATUS_LABELS[s], list.data?.counts[s]))}
      </div>
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-accent/50 bg-accent/10 px-3 py-2 text-sm">
          <span>{selected.size === 1 ? "1 pedido marcado" : `${selected.size} pedidos marcados`}: {[...selected.keys()].map((id) => `#${id}`).join(", ")}</span>
          <button disabled={createBatch.isPending} onClick={startBatch} className="rounded bg-accent px-3 py-1.5 font-semibold text-zinc-950 disabled:opacity-40">Armar plancha</button>
          <button onClick={() => setSelected(new Map())} className="text-zinc-400 hover:text-zinc-200">Desmarcar</button>
          {createBatch.error && <p className="w-full text-red-400">{createBatch.error.message}</p>}
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border border-zinc-800">
        <table className="w-full text-sm">
          <thead className="bg-zinc-900 text-left text-zinc-400">
            <tr>
              <th className="w-8 py-2 pl-3">
                {printable.length > 0 && (
                  <input type="checkbox" aria-label="Marcar todos los de esta página" checked={printable.every((o) => selected.has(o.id))}
                    onChange={(e) => toggle(printable, e.target.checked)} />
                )}
              </th>
              <th className="px-3 py-2">#</th><th>Fecha</th><th>Cliente</th><th>Prendas</th><th>Entrega</th><th>Estado</th><th className="px-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {list.data?.orders.map((o) => (
              <tr key={o.id} className="border-t border-zinc-800 hover:bg-zinc-900/60">
                <td className="pl-3">
                  {PRINTABLE.includes(o.status) && (
                    <input type="checkbox" aria-label={`Marcar el pedido #${o.id} para imprimir`} checked={selected.has(o.id)} onChange={(e) => toggle([o], e.target.checked)} />
                  )}
                </td>
                <td className="px-3 py-2"><Link to={`/admin/pedidos/${o.id}`} className="font-medium text-accent underline">#{o.id}</Link></td>
                <td className="whitespace-nowrap text-zinc-400">{formatDate(o.createdAt)}</td>
                <td><p>{o.customerName}</p><p className="text-xs text-zinc-500">{o.email}</p></td>
                <td>{o.units}</td>
                <td className="text-zinc-400">{o.shipping.name}</td>
                <td>
                  <StatusBadge status={o.status} pickup={!o.shipping.address} />
                  {o.batchIds.map((b) => <Link key={b} to={`/admin/tandas/${b}`} className="ml-2 whitespace-nowrap text-xs text-zinc-400 underline">Tanda #{b}</Link>)}
                </td>
                <td className="px-3 text-right">{money(o.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.data && !list.data.orders.length && <p className="p-4 text-sm text-zinc-400">No hay pedidos{status ? ` en “${ORDER_STATUS_LABELS[status]}”` : ""}.</p>}
      </div>
      {pages > 1 && (
        <nav className="flex items-center gap-3 text-sm">
          <button disabled={page === 1} onClick={() => setPage(page - 1)} className="rounded border border-zinc-700 px-3 py-1 disabled:opacity-40">Anterior</button>
          <span>Página {page} de {pages}</span>
          <button disabled={page === pages} onClick={() => setPage(page + 1)} className="rounded border border-zinc-700 px-3 py-1 disabled:opacity-40">Siguiente</button>
        </nav>
      )}
    </section>
  );
}
