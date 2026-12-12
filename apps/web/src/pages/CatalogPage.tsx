import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, money } from "../lib/api";
import type { CatalogCard } from "../lib/catalog";

export function CatalogPage() {
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<CatalogCard[]>("/catalog") });
  const [product, setProduct] = useState<string>();
  const products = [...new Map((catalog.data ?? []).map((c) => [c.product.slug, c.product.name])).entries()];
  const items = (catalog.data ?? []).filter((c) => !product || c.product.slug === product);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Catálogo</h1>
          <p className="text-zinc-400">Remeras ya diseñadas, listas para pedir. También podés personalizarlas.</p>
        </div>
        <Link to="/disenar" className="rounded border border-zinc-700 px-3 py-2 text-sm hover:border-accent hover:text-accent">
          Diseñá la tuya →
        </Link>
      </div>

      {products.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <Chip active={!product} onClick={() => setProduct(undefined)}>Todas</Chip>
          {products.map(([slug, name]) => (
            <Chip key={slug} active={product === slug} onClick={() => setProduct(slug)}>{name}</Chip>
          ))}
        </div>
      )}

      {catalog.isLoading && <p className="text-zinc-400">Cargando…</p>}
      {catalog.isError && <p className="text-red-400">No se pudo cargar el catálogo.</p>}
      {catalog.data && !catalog.data.length && (
        <p className="text-zinc-400">
          Todavía no hay remeras en el catálogo. <Link to="/disenar" className="text-accent underline">Diseñá la tuya</Link>.
        </p>
      )}

      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={`/catalogo/${item.slug}`} className="group block space-y-2">
              <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-zinc-900">
                {item.cover ? (
                  <>
                    <img src={item.cover} alt={item.name} loading="lazy"
                      className={`h-full w-full object-cover transition duration-300 ${item.alt ? "group-hover:opacity-0" : "group-hover:scale-105"}`} />
                    {item.alt && (
                      <img src={item.alt} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-0 transition duration-300 group-hover:opacity-100" />
                    )}
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-zinc-500">Sin foto</div>
                )}
              </div>
              <div>
                <p className="font-medium group-hover:text-accent">{item.name}</p>
                <p className="text-sm text-zinc-400">{item.product.name} · <span className="text-zinc-200">{money(item.price)}</span></p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`rounded-full border px-3 py-1 text-sm ${active ? "border-accent text-accent" : "border-zinc-700 text-zinc-300"}`}>
      {children}
    </button>
  );
}
