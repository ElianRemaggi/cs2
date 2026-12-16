import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { flushSync } from "react-dom";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  designLayerSchema, priceItem, printQuality, tierFor, ZONE_LABELS, ZONES,
  type DesignLayer, type PrintQuality, type ZoneId,
} from "@remeras/shared";
import { ShirtViewer } from "../components/ShirtViewer";
import { ZoneEditor } from "../components/ZoneEditor";
import { ImagePicker } from "../components/ImagePicker";
import { api, imageUrl, money, type ImageSummary, type PrintTier, type Product } from "../lib/api";
import { fitLayer, newLayer, useDraft } from "../lib/design";
import { loadImage, useImages } from "../lib/images";
import { cart } from "../lib/cart";
import { useAdmin } from "../lib/admin";
import { adminCatalog } from "../lib/catalog";

const MAX_LAYERS = 20;
const QUALITY: Record<PrintQuality, { label: string; className: string; hint: string }> = {
  ok: { label: "Buena calidad", className: "text-emerald-400", hint: "La imagen tiene resolución suficiente para este tamaño." },
  upscale: { label: "Se mejora con IA", className: "text-sky-400", hint: "La escalamos con IA antes de imprimir." },
  low: { label: "Calidad baja", className: "text-amber-400", hint: "Muy agrandada: aun escalada con IA puede verse pixelada. Achicala para mejorar." },
};

export function DesignPage() {
  const { slug = "" } = useParams();
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Product[]>("/products") });
  const tiers = useQuery({ queryKey: ["print-tiers"], queryFn: () => api<PrintTier[]>("/print-tiers") });
  const product = products.data?.find((p) => p.slug === slug) ?? products.data?.[0];

  if (products.isLoading || tiers.isLoading) return <p className="text-zinc-400">Cargando…</p>;
  if (products.isError || tiers.isError) return <p className="text-red-400">No se pudo cargar el editor. Probá recargar la página.</p>;
  if (!product) return <p className="text-zinc-400">No hay productos disponibles.</p>;
  return <Editor key={product.id} product={product} products={products.data!} tiers={tiers.data!} />;
}

function Editor({ product, products, tiers }: { product: Product; products: Product[]; tiers: PrintTier[] }) {
  const draft = useDraft(product.id);
  const zones = ZONES.filter((z) => product.zones[z]);
  const [zone, setZone] = useState<ZoneId>(zones[0]);
  const [selectedId, setSelectedId] = useState<string>();
  const [size, setSize] = useState<string>();
  const [showZones, setShowZones] = useState(true);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const [added, setAdded] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [clipboard, setClipboard] = useState<DesignLayer | null>(readClipboard);

  const color = product.colors.find((c) => c.hex === draft.color) ?? product.colors[0];
  const spec = product.zones[zone]!;
  const layers = draft.layers.filter((l) => product.zones[l.zone]);
  const zoneLayers = layers.filter((l) => l.zone === zone);
  const images = useImages(layers.map((l) => l.imageId));
  const meta = useQueries({
    queries: [...new Set(layers.map((l) => l.imageId))].map((id) => ({
      queryKey: ["image", id],
      queryFn: () => api<ImageSummary>(`/images/${encodeURIComponent(id)}`),
      staleTime: Infinity,
    })),
  });
  const names = new Map(meta.flatMap((q) => (q.data ? [[q.data.id, q.data.name] as const] : [])));
  const price = priceItem(product.basePrice, layers, tiers, 1, product.zones);

  useEffect(() => {
    if (picking) dialog.current?.showModal();
    else dialog.current?.close();
  }, [picking]);

  useEffect(() => setAdded(false), [draft.layers, size, color.hex]);

  function update(layer: DesignLayer) {
    const fitted = fitLayer(layer, product.zones[layer.zone]!, tiers);
    draft.setLayers((all) => all.map((l) => (l.id === layer.id ? fitted : l)));
  }

  function remove(id: string) {
    draft.setLayers((all) => all.filter((l) => l.id !== id));
    if (selectedId === id) setSelectedId(undefined);
  }

  function reorder(id: string, step: -1 | 1) {
    draft.setLayers((all) => {
      const i = all.findIndex((l) => l.id === id);
      const j = i + step;
      if (i < 0 || j < 0 || j >= all.length) return all;
      const copy = [...all];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  }

  function copy(layer: DesignLayer) {
    setClipboard(layer);
    sessionStorage.setItem(CLIPBOARD_KEY, JSON.stringify(layer));
  }

  /** Agrega copias de capas en una zona (ajustadas a su área) y selecciona la última. */
  function insert(copies: DesignLayer[]) {
    setError(undefined);
    if (layers.length + copies.length > MAX_LAYERS) return setError(`Máximo ${MAX_LAYERS} imágenes por prenda.`);
    const fitted = copies.map((l) => fitLayer({ ...l, id: crypto.randomUUID().slice(0, 8) }, product.zones[l.zone]!, tiers));
    draft.setLayers((all) => [...all, ...fitted]);
    const last = fitted[fitted.length - 1];
    if (last) { setZone(last.zone); setSelectedId(last.id); }
  }

  /** Pega lo copiado en la zona abierta; si cae justo encima de otra igual, se corre 1 cm. */
  function paste() {
    if (!clipboard) return;
    const overlaps = (l: DesignLayer) => l.zone === zone && l.imageId === clipboard.imageId && Math.abs(l.x - clipboard.x) < 0.5 && Math.abs(l.y - clipboard.y) < 0.5;
    const shift = layers.some(overlaps) ? 1 : 0;
    insert([{ ...clipboard, zone, x: clipboard.x + shift, y: clipboard.y + shift }]);
  }

  function duplicate(layer: DesignLayer) {
    insert([{ ...layer, x: layer.x + 1, y: layer.y + 1 }]);
  }

  /**
   * Copia las capas de una manga a la otra, espejadas: los moldes de las mangas son simétricos
   * (en una el lado izquierdo del área es el frente y en la otra la espalda), así que se invierte
   * la posición horizontal y la rotación. La imagen no se da vuelta, para que el texto se lea bien.
   */
  function mirrorSleeve(from: "sleeveLeft" | "sleeveRight") {
    const to = from === "sleeveLeft" ? "sleeveRight" : "sleeveLeft";
    const target = product.zones[to];
    if (!target) return;
    const source = layers.filter((l) => l.zone === from);
    const kept = draft.layers.filter((l) => l.zone !== to);
    if (kept.length + source.length > MAX_LAYERS) return setError(`Máximo ${MAX_LAYERS} imágenes por prenda.`);
    setError(undefined);
    const mirrored = source.map((l) => fitLayer(
      { ...l, id: crypto.randomUUID().slice(0, 8), zone: to, x: target.widthCm - l.x, rotation: -l.rotation },
      target,
      tiers,
    ));
    draft.setLayers(() => [...kept, ...mirrored]);
    setZone(to);
    setSelectedId(undefined);
  }

  async function add(image: ImageSummary) {
    setPicking(false);
    setError(undefined);
    if (layers.length >= MAX_LAYERS) return setError(`Máximo ${MAX_LAYERS} imágenes por prenda.`);
    try {
      const img = await loadImage(image.id);
      const layer = newLayer(image.id, zone, spec, img, tiers);
      draft.setLayers((all) => [...all, layer]);
      setSelectedId(layer.id);
    } catch {
      setError("No se pudo cargar esa imagen. Probá con otra.");
    }
  }

  /** Miniatura del render 3D actual, sin las guías de las zonas. */
  async function snapshot(maxSide = 320) {
    const canvas = glCanvas.current;
    if (!canvas) return undefined;
    flushSync(() => setCapturing(true));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const thumb = document.createElement("canvas");
    const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
    thumb.width = Math.round(canvas.width * scale);
    thumb.height = Math.round(canvas.height * scale);
    thumb.getContext("2d")!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    setCapturing(false);
    return thumb.toDataURL("image/jpeg", 0.8);
  }

  async function addToCart() {
    setError(undefined);
    if (!size) return setError("Elegí un talle.");
    if (!layers.length) return setError("Agregá al menos un sticker.");
    try {
      cart.add({
        productName: product.name,
        productSlug: product.slug,
        colorName: color.name,
        design: { productId: product.id, color: color.hex, layers },
        size,
        quantity: 1,
        preview: await snapshot().catch(() => undefined),
      });
      setAdded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo agregar al carrito.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {products.map((p) => (
          <Link
            key={p.slug}
            to={`/disenar/${p.slug}`}
            className={`rounded-full border px-3 py-1 text-sm ${p.id === product.id ? "border-accent text-accent" : "border-zinc-700 text-zinc-300"}`}
          >
            {p.name}
          </Link>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr_320px] lg:grid-cols-2">
        {/* Vista 3D */}
        <div className="h-[60vh] min-h-96 overflow-hidden rounded-lg border border-zinc-800">
          {product.modelUrl ? (
            <ShirtViewer url={product.modelUrl} color={color.hex} zones={product.zones} showZones={showZones && !capturing}
              layers={layers} images={images} activeZone={capturing ? undefined : zone} onCanvas={(c) => { glCanvas.current = c; }} />
          ) : (
            <p className="p-6 text-zinc-400">Este producto todavía no tiene modelo 3D.</p>
          )}
        </div>

        {/* Editor de la zona */}
        <section className="space-y-3">
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Zona de impresión">
            {zones.map((z) => {
              const count = layers.filter((l) => l.zone === z).length;
              return (
                <button
                  key={z}
                  role="tab"
                  aria-selected={z === zone}
                  onClick={() => { setZone(z); setSelectedId(undefined); }}
                  className={`rounded px-3 py-1.5 text-sm ${z === zone ? "bg-accent font-semibold text-zinc-950" : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"}`}
                >
                  {ZONE_LABELS[z]}{count ? ` (${count})` : ""}
                </button>
              );
            })}
          </div>
          <ZoneEditor
            spec={spec}
            color={color.hex}
            layers={zoneLayers}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onChange={update}
            onRemove={remove}
            onCopy={copy}
            onPaste={paste}
            onDuplicate={duplicate}
          />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {(() => {
              const selected = zoneLayers.find((l) => l.id === selectedId);
              const tool = "rounded border border-zinc-700 px-2.5 py-1 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent";
              return (
                <>
                  <button type="button" className={tool} disabled={!selected} onClick={() => selected && copy(selected)} title="Ctrl+C">Copiar</button>
                  <button type="button" className={tool} disabled={!clipboard} onClick={paste}
                    title={clipboard ? `Pegar en ${ZONE_LABELS[zone].toLowerCase()} (Ctrl+V)` : "Primero copiá un sticker"}>
                    Pegar{clipboard ? ` en ${ZONE_LABELS[zone].toLowerCase()}` : ""}
                  </button>
                  <button type="button" className={tool} disabled={!selected} onClick={() => selected && duplicate(selected)} title="Ctrl+D">Duplicar</button>
                  {(zone === "sleeveLeft" || zone === "sleeveRight") && zoneLayers.length > 0 && (
                    <button type="button" className={tool} onClick={() => mirrorSleeve(zone)}
                      title="Copia los stickers de esta manga a la otra, en espejo, reemplazando lo que tenga">
                      Copiar espejado a la {zone === "sleeveLeft" ? "manga derecha" : "manga izquierda"}
                    </button>
                  )}
                </>
              );
            })()}
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">Área imprimible {spec.widthCm} × {spec.heightCm} cm. Arrastrá para mover, la esquina escala y el punto rota.</p>
            <button onClick={() => setPicking(true)} className="shrink-0 rounded bg-accent px-3 py-2 text-sm font-semibold text-zinc-950">
              + Agregar sticker
            </button>
          </div>
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
        </section>

        {/* Opciones y precio */}
        <aside className="space-y-5 lg:col-span-2 xl:col-span-1">
          <div>
            <h1 className="text-2xl font-bold">{product.name}</h1>
            <p className="text-sm text-zinc-400">Base {money(product.basePrice)}</p>
          </div>
          <section>
            <h2 className="mb-2 text-sm font-medium text-zinc-300">Color: {color.name}</h2>
            <div className="flex flex-wrap gap-2">
              {product.colors.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.name}
                  aria-label={c.name}
                  aria-pressed={c.hex === color.hex}
                  onClick={() => draft.setColor(c.hex)}
                  className={`h-8 w-8 rounded-full border-2 ${c.hex === color.hex ? "border-accent ring-2 ring-accent/40" : "border-zinc-700"}`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </section>
          <section>
            <h2 className="mb-2 text-sm font-medium text-zinc-300">Talle</h2>
            <div className="flex flex-wrap gap-2">
              {product.sizes.map((s) => (
                <button key={s} type="button" aria-pressed={s === size} onClick={() => setSize(s)}
                  className={`min-w-11 rounded border px-3 py-1.5 text-sm ${s === size ? "border-accent text-accent" : "border-zinc-700"}`}>
                  {s}
                </button>
              ))}
            </div>
          </section>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} />
            Mostrar áreas de impresión
          </label>

          <section className="space-y-2">
            <h2 className="text-sm font-medium text-zinc-300">Stickers ({layers.length})</h2>
            {!layers.length && <p className="text-sm text-zinc-500">Elegí una zona y tocá “Agregar sticker”.</p>}
            <ul className="space-y-2">
              {layers.map((layer, index) => {
                const img = images.get(layer.imageId);
                const quality = img ? QUALITY[printQuality(img.naturalWidth, layer.widthCm)] : undefined;
                const tier = tierFor(layer, tiers, product.zones[layer.zone]);
                const selected = layer.id === selectedId;
                return (
                  <li
                    key={layer.id}
                    className={`flex gap-2 rounded border p-2 text-xs ${selected ? "border-accent" : "border-zinc-800"}`}
                    onClick={() => { setZone(layer.zone); setSelectedId(layer.id); }}
                  >
                    <img src={imageUrl(layer.imageId)} alt="" className="h-12 w-12 shrink-0 rounded bg-zinc-800 object-contain" />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate font-medium">{names.get(layer.imageId) ?? "Imagen"}</p>
                      <p className="text-zinc-400">
                        {ZONE_LABELS[layer.zone]} · {layer.widthCm.toLocaleString("es-AR")} × {layer.heightCm.toLocaleString("es-AR")} cm
                      </p>
                      <p>
                        <span className="text-zinc-300">{tier?.name ?? "—"}</span>
                        {tier && <span className="text-zinc-400"> · {money(tier.price)}</span>}
                      </p>
                      {quality && <p className={quality.className} title={quality.hint}>{quality.label}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <button aria-label="Quitar" title="Quitar" onClick={(e) => { e.stopPropagation(); remove(layer.id); }}
                        className="rounded px-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400">✕</button>
                      <button aria-label="Traer adelante" title="Traer adelante" disabled={index === layers.length - 1}
                        onClick={(e) => { e.stopPropagation(); reorder(layer.id, 1); }}
                        className="rounded px-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30">↑</button>
                      <button aria-label="Llevar atrás" title="Llevar atrás" disabled={index === 0}
                        onClick={(e) => { e.stopPropagation(); reorder(layer.id, -1); }}
                        className="rounded px-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30">↓</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-1 rounded-lg border border-zinc-800 p-3 text-sm">
            <div className="flex justify-between text-zinc-400"><span>Prenda</span><span>{money(price.base)}</span></div>
            <div className="flex justify-between text-zinc-400"><span>Estampas ({price.lines.length})</span><span>{money(price.unit - price.base)}</span></div>
            <div className="flex justify-between border-t border-zinc-800 pt-1 text-base font-semibold"><span>Total</span><span>{money(price.unit)}</span></div>
            {!size && layers.length > 0 && <p className="pt-1 text-xs text-amber-400">Elegí un talle para agregarla al carrito.</p>}
            <button
              onClick={addToCart}
              disabled={!size || !layers.length}
              className="mt-2 w-full rounded bg-accent px-3 py-2 font-semibold text-zinc-950 disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              Agregar al carrito
            </button>
            {added && (
              <p className="pt-1 text-sm text-emerald-400" role="status">
                ¡Agregada! <Link to="/carrito" className="underline">Ir al carrito</Link> o seguí diseñando.
              </p>
            )}
          </section>
        </aside>
      </div>

      <AdminCatalogBox
        layers={layers}
        design={{ productId: product.id, color: color.hex, layers }}
        snapshot={() => snapshot(1000)}
      />

      <dialog
        ref={dialog}
        onClose={() => setPicking(false)}
        className="m-auto w-[min(960px,95vw)] rounded-lg border border-zinc-700 bg-zinc-950 p-0 text-zinc-100 backdrop:bg-black/70"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="font-semibold">Agregar a {ZONE_LABELS[zone].toLowerCase()}</h2>
          <button onClick={() => setPicking(false)} className="rounded px-2 py-1 text-zinc-400 hover:bg-zinc-800">Cerrar</button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto p-4">
          {picking && <ImagePicker onPick={add} initialCategory="stickers" compact />}
        </div>
      </dialog>
    </div>
  );
}

/** Solo para el admin: guarda el diseño actual en el catálogo o actualiza el que se está editando. */
function AdminCatalogBox({ layers, design, snapshot }: {
  layers: DesignLayer[];
  design: { productId: number; color: string; layers: DesignLayer[] };
  snapshot: () => Promise<string | undefined>;
}) {
  const admin = useAdmin();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const editingId = Number(params.get("catalogo")) || undefined;
  const editing = useQuery({
    queryKey: ["admin-catalog", editingId],
    queryFn: () => adminCatalog.get(editingId!),
    enabled: !!admin.data && !!editingId,
  });
  const [name, setName] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const preview = await snapshot().catch(() => undefined);
      return editingId
        ? adminCatalog.update(editingId, { design, preview })
        : adminCatalog.create({ name: name.trim(), design, preview });
    },
    onSuccess: (item) => {
      queryClient.invalidateQueries({ queryKey: ["admin-catalog"] });
      queryClient.invalidateQueries({ queryKey: ["admin-catalog-list"] });
      queryClient.invalidateQueries({ queryKey: ["catalog"] });
      navigate(`/admin/catalogo/${item.id}`);
    },
  });

  if (!admin.data) return null;
  return (
    <section className="space-y-2 rounded-lg border border-dashed border-accent/50 p-4 text-sm">
      <h2 className="font-semibold text-accent">Admin · Catálogo</h2>
      {editingId ? (
        <p className="text-zinc-300">
          Editando el diseño del catálogo <strong>{editing.data?.name ?? `#${editingId}`}</strong>.
          Guardá para reemplazar el diseño y su vista 3D (las fotos no cambian).
        </p>
      ) : (
        <label className="block space-y-1">
          <span className="text-zinc-300">Nombre para el catálogo</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ej: AWP Dragon Lore espalda"
            className="w-full max-w-md rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5" />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => save.mutate()}
          disabled={save.isPending || !layers.length || (!editingId && name.trim().length < 2)}
          className="rounded bg-accent px-3 py-2 font-semibold text-zinc-950 disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          {save.isPending ? "Guardando…" : editingId ? "Guardar cambios" : "Guardar en el catálogo"}
        </button>
        {editingId && <Link to={`/admin/catalogo/${editingId}`} className="text-zinc-400 underline">Volver sin guardar</Link>}
      </div>
      {save.error && <p className="text-red-400" role="alert">{save.error.message}</p>}
    </section>
  );
}

const CLIPBOARD_KEY = "remeras:portapapeles";

/** Sticker copiado: se guarda en la pestaña para poder pegarlo en otra zona o prenda. */
function readClipboard(): DesignLayer | null {
  try {
    const parsed = designLayerSchema.safeParse(JSON.parse(sessionStorage.getItem(CLIPBOARD_KEY) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
