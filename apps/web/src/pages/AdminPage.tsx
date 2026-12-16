import { Link, Navigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ZONE_LABELS, ZONES } from "@remeras/shared";
import { api, money, type PrintTier, type Product } from "../lib/api";
import { useAdmin } from "../lib/admin";
import { AdminOrders } from "../components/AdminOrders";
import { AdminPrint } from "../components/AdminPrint";
import { adminCatalog } from "../lib/catalog";

export function AdminPage() {
  const admin = useAdmin();
  const queryClient = useQueryClient();
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Product[]>("/products"), enabled: !!admin.data });
  const tiers = useQuery({ queryKey: ["print-tiers"], queryFn: () => api<PrintTier[]>("/print-tiers"), enabled: !!admin.data });
  const catalog = useQuery({ queryKey: ["admin-catalog-list"], queryFn: adminCatalog.list, enabled: !!admin.data });
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => queryClient.setQueryData(["admin-me"], null),
  });

  if (admin.isLoading) return <p className="text-zinc-400">Cargando…</p>;
  if (!admin.data) return <Navigate to="/admin/login" replace />;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Panel de administración</h1>
          <p className="text-sm text-zinc-400">{admin.data.email}</p>
        </div>
        <button onClick={() => logout.mutate()} className="rounded border border-zinc-700 px-3 py-1.5 text-sm">Salir</button>
      </div>

      <AdminOrders />

      <AdminPrint />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Catálogo ({catalog.data?.length ?? 0})</h2>
          <Link to="/disenar" className="rounded bg-accent px-3 py-1.5 text-sm font-semibold text-zinc-950">+ Nuevo diseño</Link>
        </div>
        <p className="text-xs text-zinc-500">Armá la remera en el editor y usá “Guardar en el catálogo”. Después subile fotos y publicala.</p>
        {catalog.data && !catalog.data.length && <p className="text-sm text-zinc-500">Todavía no hay diseños en el catálogo.</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {catalog.data?.map((c) => (
            <li key={c.id}>
              <Link to={`/admin/catalogo/${c.id}`} className="group block space-y-1 text-sm">
                <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-zinc-900">
                  {c.cover && <img src={c.cover} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  <span className={`absolute left-2 top-2 rounded px-1.5 text-xs font-semibold ${c.published ? "bg-emerald-500 text-zinc-950" : "bg-zinc-800 text-zinc-300"}`}>
                    {c.published ? "Publicado" : "Borrador"}
                  </span>
                </div>
                <p className="truncate font-medium group-hover:text-accent">{c.name}</p>
                <p className="text-xs text-zinc-400">{c.productName} · {c.photoCount} fotos</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Productos</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {products.data?.map((p) => (
            <article key={p.id} className="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm">
              <div className="flex justify-between"><strong>{p.name}</strong><span>{money(p.basePrice)}</span></div>
              <p className="text-zinc-400">Talles: {p.sizes.join(", ")}</p>
              <div className="flex flex-wrap gap-1">
                {p.colors.map((c) => <span key={c.hex} title={c.name} className="h-5 w-5 rounded-full border border-zinc-700" style={{ backgroundColor: c.hex }} />)}
              </div>
              <ul className="text-zinc-400">
                {ZONES.map((z) => p.zones[z] && <li key={z}>{ZONE_LABELS[z]}: {p.zones[z]!.widthCm} × {p.zones[z]!.heightCm} cm</li>)}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Rangos de impresión</h2>
        <table className="w-full max-w-lg text-sm">
          <thead className="text-left text-zinc-400"><tr><th className="py-1">Rango</th><th>Lado máximo</th><th className="text-right">Precio</th></tr></thead>
          <tbody>
            {tiers.data?.map((t) => (
              <tr key={t.code} className="border-t border-zinc-800"><td className="py-1.5">{t.name}</td><td>{t.maxSideCm} cm</td><td className="text-right">{money(t.price)}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-zinc-500">Precios y zonas de ejemplo. La edición desde este panel llega en la fase 5.</p>
      </section>
    </div>
  );
}
