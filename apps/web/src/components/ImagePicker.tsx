import { useDeferredValue, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, imageUrl, type Category, type ImagePage, type ImageSummary } from "../lib/api";

const format = new Intl.NumberFormat("es-AR");

/** Buscador del índice de imágenes CS2. Lo usan la galería y (en la fase 2) el editor. */
export function ImagePicker({ onPick, initialCategory = "", compact = false }: { onPick?: (image: ImageSummary) => void; initialCategory?: string; compact?: boolean }) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState(initialCategory);
  const [page, setPage] = useState(1);
  const query = useDeferredValue(q);

  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/images/categories") });
  const names = new Map(categories.data?.map((c) => [c.id, c.name]));
  const params = new URLSearchParams({ page: String(page), ...(query ? { q: query } : {}), ...(category ? { category } : {}) });
  const images = useQuery({
    queryKey: ["images", query, category, page],
    queryFn: () => api<ImagePage>("/images?" + params),
    placeholderData: keepPreviousData,
  });
  const pages = images.data ? Math.max(1, Math.ceil(images.data.total / images.data.pageSize)) : 1;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1); }}
          placeholder="Buscar: AK-47, Dragon Lore, sticker…"
          className="min-w-60 flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2"
        />
        <select
          value={category}
          onChange={(e) => { setCategory(e.target.value); setPage(1); }}
          className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2"
        >
          <option value="">Todas las categorías</option>
          {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <p className="text-sm text-zinc-400" role="status">
        {images.isError ? "No se pudieron cargar las imágenes." : images.data ? `${format.format(images.data.total)} imágenes` : "Cargando…"}
      </p>
      <div className={compact ? "grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6" : "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6"}>
        {images.data?.items.map((img) => (
          <button
            key={img.id}
            type="button"
            onClick={() => onPick?.(img)}
            className="group overflow-hidden rounded border border-zinc-800 bg-zinc-900 text-left hover:border-accent"
            style={img.color ? { borderBottomColor: img.color, borderBottomWidth: 3 } : undefined}
          >
            <div className="flex aspect-square items-center justify-center bg-zinc-800/40 p-2">
              <img src={imageUrl(img.id)} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="p-2">
              <p className="truncate text-xs font-medium">{img.name}</p>
              <p className="truncate text-[11px] text-zinc-500">{[names.get(img.category), img.rarity].filter(Boolean).join(" · ")}</p>
            </div>
          </button>
        ))}
      </div>
      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm">
          <button disabled={page === 1} onClick={() => setPage(page - 1)} className="rounded border border-zinc-700 px-3 py-1 disabled:opacity-40">Anterior</button>
          <span>Página {page} de {format.format(pages)}</span>
          <button disabled={page === pages} onClick={() => setPage(page + 1)} className="rounded border border-zinc-700 px-3 py-1 disabled:opacity-40">Siguiente</button>
        </nav>
      )}
    </section>
  );
}
