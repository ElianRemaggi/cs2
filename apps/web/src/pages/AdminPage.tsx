import { Link, Navigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAdmin } from "../lib/admin";
import { AdminOrders } from "../components/AdminOrders";
import { AdminPrint } from "../components/AdminPrint";
import { AdminStore } from "../components/AdminStore";
import { adminCatalog } from "../lib/catalog";

export function AdminPage() {
  const admin = useAdmin();
  const queryClient = useQueryClient();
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

      <AdminStore />
    </div>
  );
}
