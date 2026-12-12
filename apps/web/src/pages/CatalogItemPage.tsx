import { lazy, Suspense, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ZONE_LABELS } from "@remeras/shared";
import { api, money } from "../lib/api";
import type { CatalogItem } from "../lib/catalog";
import { cart } from "../lib/cart";
import { writeDraft } from "../lib/design";

// El visor 3D (three.js) se carga solo si lo piden
const Viewer3D = lazy(() => import("../components/CatalogViewer3D").then((m) => ({ default: m.CatalogViewer3D })));

type Slide = { kind: "photo"; url: string } | { kind: "3d" };

export function CatalogItemPage() {
  const { slug = "" } = useParams();
  const query = useQuery({ queryKey: ["catalog", slug], queryFn: () => api<CatalogItem>(`/catalog/${encodeURIComponent(slug)}`) });

  if (query.isLoading) return <p className="text-zinc-400">Cargando…</p>;
  if (!query.data) {
    return (
      <p className="text-zinc-400">
        No encontramos esta remera. <Link to="/catalogo" className="text-accent underline">Volver al catálogo</Link>
      </p>
    );
  }
  return <Item key={query.data.id} item={query.data} />;
}

function Item({ item }: { item: CatalogItem }) {
  const navigate = useNavigate();
  const { product, design, price } = item;
  const slides: Slide[] = [
    ...item.photos.map((p) => ({ kind: "photo" as const, url: p.url })),
    ...(item.preview ? [{ kind: "photo" as const, url: item.preview }] : []),
    ...(product.modelUrl ? [{ kind: "3d" as const }] : []),
  ];
  const [index, setIndex] = useState(0);
  const [size, setSize] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string>();
  const [added, setAdded] = useState(false);
  const slide = slides[index];
  const color = product.colors.find((c) => c.hex.toLowerCase() === design.color.toLowerCase());
  const zones = [...new Set(design.layers.map((l) => l.zone))];
  const cover = item.photos[0]?.url ?? item.preview ?? undefined;

  function addToCart() {
    setError(undefined);
    if (!size) return setError("Elegí un talle.");
    try {
      cart.add({
        productName: `${product.name} · ${item.name}`,
        productSlug: product.slug,
        colorName: color?.name ?? design.color,
        design,
        size,
        quantity,
        preview: cover,
      });
      setAdded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo agregar al carrito.");
    }
  }

  function customize() {
    writeDraft(product.id, { color: design.color, layers: design.layers });
    navigate(`/disenar/${product.slug}`);
  }

  return (
    <div className="space-y-4">
      <Link to="/catalogo" className="text-sm text-zinc-400 hover:text-zinc-200">← Catálogo</Link>
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        {/* Galería */}
        <div className="space-y-3">
          <div className="relative aspect-[4/5] max-h-[75vh] w-full overflow-hidden rounded-lg bg-zinc-900 sm:aspect-square">
            {slide?.kind === "photo" && <img src={slide.url} alt={item.name} className="h-full w-full object-contain" />}
            {slide?.kind === "3d" && (
              <Suspense fallback={<p className="p-6 text-zinc-400">Cargando vista 3D…</p>}>
                <Viewer3D product={product} design={design} />
              </Suspense>
            )}
            {!slide && <div className="flex h-full items-center justify-center text-zinc-500">Sin fotos</div>}
            {slides.length > 1 && (
              <>
                <button aria-label="Anterior" onClick={() => setIndex((index - 1 + slides.length) % slides.length)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-lg hover:bg-black/80">‹</button>
                <button aria-label="Siguiente" onClick={() => setIndex((index + 1) % slides.length)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-lg hover:bg-black/80">›</button>
              </>
            )}
          </div>
          {slides.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {slides.map((s, i) => (
                <button key={i} onClick={() => setIndex(i)} aria-label={s.kind === "3d" ? "Vista 3D" : `Foto ${i + 1}`}
                  className={`h-20 w-20 shrink-0 overflow-hidden rounded border-2 bg-zinc-900 ${i === index ? "border-accent" : "border-transparent"}`}>
                  {s.kind === "photo"
                    ? <img src={s.url} alt="" className="h-full w-full object-cover" />
                    : <span className="flex h-full items-center justify-center text-sm font-semibold text-zinc-300">3D</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Compra */}
        <aside className="space-y-5">
          <div>
            <h1 className="text-3xl font-bold">{item.name}</h1>
            <p className="text-zinc-400">{product.name}{color ? ` · ${color.name}` : ""}</p>
            <p className="mt-2 text-2xl font-semibold">{money(price.unit)}</p>
          </div>
          {item.description && <p className="whitespace-pre-line text-sm text-zinc-300">{item.description}</p>}
          <p className="text-sm text-zinc-400">Estampado en: {zones.map((z) => ZONE_LABELS[z].toLowerCase()).join(", ")}.</p>

          <section>
            <h2 className="mb-2 text-sm font-medium text-zinc-300">Talle</h2>
            <div className="flex flex-wrap gap-2">
              {product.sizes.map((s) => (
                <button key={s} type="button" aria-pressed={s === size} onClick={() => { setSize(s); setAdded(false); }}
                  className={`min-w-11 rounded border px-3 py-1.5 text-sm ${s === size ? "border-accent text-accent" : "border-zinc-700"}`}>
                  {s}
                </button>
              ))}
            </div>
          </section>

          <label className="flex items-center gap-3 text-sm text-zinc-300">
            Cantidad
            <input type="number" min={1} max={20} value={quantity}
              onChange={(e) => setQuantity(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
              className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1" />
          </label>

          <div className="space-y-2">
            <button onClick={addToCart}
              className="w-full rounded bg-accent px-3 py-2.5 font-semibold text-zinc-950">
              Agregar al carrito
            </button>
            <button onClick={customize} className="w-full rounded border border-zinc-700 px-3 py-2.5 text-sm hover:border-accent hover:text-accent">
              Personalizar este diseño
            </button>
            {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
            {added && (
              <p className="text-sm text-emerald-400" role="status">
                ¡Agregada! <Link to="/carrito" className="underline">Ir al carrito</Link>
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
