import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ZONE_LABELS, ZONES, type ProductColor, type ProductUpdate, type ShippingOption, type ShippingUpdate } from "@remeras/shared";
import { api, ApiError, type PrintTier, type Product } from "../lib/api";

type AdminProduct = Product & { active: boolean; publishedDesigns: number };

const input = "rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5";
const numberValue = (n: number) => (Number.isNaN(n) ? "" : n);

/** Mensajes concretos de cada campo si los hay; si no, el general. */
function ErrorText({ error }: { error: Error | null }) {
  if (!error) return null;
  const details = error instanceof ApiError && error.fields ? [...new Set(Object.values(error.fields).flat())] : [];
  return <p className="text-sm text-red-400" role="alert">{details.length ? details.join(". ") : error.message}</p>;
}

function SaveBar({ dirty, pending, saved, error, onReset, children }: {
  dirty: boolean; pending: boolean; saved: boolean; error: Error | null; onReset: () => void; children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <button disabled={!dirty || pending} className="rounded bg-accent px-3 py-1.5 font-semibold text-zinc-950 disabled:opacity-40">{pending ? "Guardando…" : "Guardar"}</button>
      {dirty && <button type="button" onClick={onReset} className="text-zinc-400 hover:text-zinc-200">Descartar cambios</button>}
      {children}
      {saved && !dirty && <span className="text-emerald-400" role="status">Guardado</span>}
      <ErrorText error={error} />
    </div>
  );
}

/** Lo que ve el cliente sale de estas consultas: se refrescan después de cada cambio. */
function useRefreshStore() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ["admin-products", "products", "print-tiers", "shipping-options", "catalog"]) queryClient.invalidateQueries({ queryKey: [key] });
  };
}

/** Productos, precios de impresión y envíos. */
export function AdminStore() {
  const products = useQuery({ queryKey: ["admin-products"], queryFn: () => api<AdminProduct[]>("/admin/store/products") });
  const tiers = useQuery({ queryKey: ["print-tiers"], queryFn: () => api<PrintTier[]>("/print-tiers") });
  const shipping = useQuery({ queryKey: ["shipping-options"], queryFn: () => api<ShippingOption[]>("/shipping-options") });
  return (
    <>
      <section className="space-y-3">
        <h2 className="font-semibold">Productos</h2>
        <p className="text-xs text-zinc-500">Los cambios se ven en la tienda enseguida. Los pedidos ya hechos conservan su precio.</p>
        <ErrorText error={products.error} />
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {products.data?.map((p) => <ProductForm key={p.id} product={p} />)}
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Precio de las estampas</h2>
        <ErrorText error={tiers.error} />
        {tiers.data && <TiersForm tiers={tiers.data} />}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Entrega y envíos</h2>
        <ErrorText error={shipping.error} />
        {shipping.data && <ShippingForm options={shipping.data} />}
        <PickupForm />
      </section>
    </>
  );
}

function ProductForm({ product }: { product: AdminProduct }) {
  const refresh = useRefreshStore();
  const [edit, setEdit] = useState<Partial<ProductUpdate>>({});
  const [newSize, setNewSize] = useState("");
  const value: ProductUpdate = {
    name: product.name, description: product.description, basePrice: product.basePrice,
    sizes: product.sizes, colors: product.colors, active: product.active, ...edit,
  };
  const dirty = Object.keys(edit).length > 0;
  const save = useMutation({
    mutationFn: () => api(`/admin/store/products/${product.id}`, { method: "PUT", json: value }),
    onSuccess: () => { setEdit({}); refresh(); },
  });
  const set = (patch: Partial<ProductUpdate>) => setEdit({ ...edit, ...patch });
  const setColor = (index: number, patch: Partial<ProductColor>) => set({ colors: value.colors.map((c, i) => (i === index ? { ...c, ...patch } : c)) });

  function addSize() {
    const size = newSize.trim().toUpperCase();
    if (size && !value.sizes.includes(size)) set({ sizes: [...value.sizes, size] });
    setNewSize("");
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (product.active && !value.active) {
      const n = product.publishedDesigns;
      const designs = n ? ` También ${n === 1 ? "se oculta 1 diseño publicado" : `se ocultan ${n} diseños publicados`} del catálogo.` : "";
      if (!confirm(`“${product.name}” va a dejar de verse en la tienda.${designs} ¿Seguir?`)) return;
    }
    save.mutate();
  }

  return (
    <form onSubmit={submit} className={`space-y-4 rounded-lg border p-4 text-sm ${value.active ? "border-zinc-800" : "border-amber-500/50"}`}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-40 flex-1 space-y-1">
          <span className="block text-zinc-400">Nombre</span>
          <input required maxLength={60} value={value.name} onChange={(e) => set({ name: e.target.value })} className={`${input} w-full`} />
        </label>
        <label className="space-y-1">
          <span className="block text-zinc-400">Precio sin estampas ($)</span>
          <input type="number" required min={1} step={1} value={numberValue(value.basePrice)} onChange={(e) => set({ basePrice: e.target.valueAsNumber })} className={`${input} w-36`} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="block text-zinc-400">Descripción (opcional)</span>
        <input maxLength={300} value={value.description ?? ""} placeholder="Algodón peinado 24/1, corte unisex" onChange={(e) => set({ description: e.target.value })} className={`${input} w-full`} />
      </label>

      <fieldset className="space-y-1">
        <legend className="text-zinc-400">Talles</legend>
        <div className="flex flex-wrap items-center gap-2">
          {value.sizes.map((s) => (
            <span key={s} className="inline-flex items-center gap-1 rounded border border-zinc-700 py-1 pl-2 pr-1">
              {s}
              <button type="button" aria-label={`Quitar talle ${s}`} onClick={() => set({ sizes: value.sizes.filter((x) => x !== s) })} className="px-1 text-zinc-500 hover:text-red-400">×</button>
            </span>
          ))}
          <input value={newSize} maxLength={10} placeholder="Agregar" aria-label="Agregar talle" onChange={(e) => setNewSize(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSize(); } }} onBlur={addSize} className={`${input} w-24 py-1`} />
        </div>
      </fieldset>

      <details>
        <summary className="cursor-pointer text-zinc-400">
          Colores ({value.colors.length})
          <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
            {value.colors.map((c, i) => <span key={i} title={c.name} className="h-4 w-4 rounded-full border border-zinc-600" style={{ backgroundColor: c.hex }} />)}
          </span>
        </summary>
        <ul className="grid gap-2 pt-3 sm:grid-cols-2">
          {value.colors.map((c, i) => (
            <li key={i} className="flex items-center gap-2">
              <input type="color" value={c.hex} aria-label={`Tono de ${c.name || "color nuevo"}`} onChange={(e) => setColor(i, { hex: e.target.value })} className="h-8 w-9 shrink-0 rounded border border-zinc-700 bg-transparent" />
              <input required maxLength={40} value={c.name} placeholder="Nombre" aria-label="Nombre del color" onChange={(e) => setColor(i, { name: e.target.value })} className={`${input} min-w-0 flex-1 py-1`} />
              <button type="button" aria-label={`Quitar ${c.name || "color"}`} onClick={() => set({ colors: value.colors.filter((_, j) => j !== i) })} className="px-1 text-zinc-500 hover:text-red-400">×</button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => set({ colors: [...value.colors, { name: "", hex: "#808080" }] })} className="pt-3 text-accent">+ Agregar color</button>
      </details>

      <p className="text-xs text-zinc-500">
        Áreas de impresión: {ZONES.flatMap((z) => (product.zones[z] ? [`${ZONE_LABELS[z].toLowerCase()} ${product.zones[z]!.widthCm} × ${product.zones[z]!.heightCm} cm`] : [])).join(", ")}
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={value.active} onChange={(e) => set({ active: e.target.checked })} />
        A la venta {!value.active && <span className="text-amber-400">(oculto en la tienda)</span>}
      </label>
      <SaveBar dirty={dirty} pending={save.isPending} saved={save.isSuccess} error={save.error} onReset={() => { setEdit({}); save.reset(); }} />
    </form>
  );
}

function TiersForm({ tiers }: { tiers: PrintTier[] }) {
  const refresh = useRefreshStore();
  const [edit, setEdit] = useState<Record<string, number>>({});
  const rows = tiers.map((t) => ({ ...t, price: edit[t.code] ?? t.price }));
  const save = useMutation({
    mutationFn: () => api("/admin/store/print-tiers", { method: "PUT", json: rows.map(({ code, price }) => ({ code, price })) }),
    onSuccess: () => { setEdit({}); refresh(); },
  });
  const cheaper = rows.find((t, i) => i > 0 && t.price < rows[i - 1].price);
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="max-w-xl space-y-3 rounded-lg border border-zinc-800 p-4 text-sm">
      <p className="text-zinc-400">Cada imagen se cobra según el lado más largo de lo que se imprime.</p>
      <table className="w-full">
        <thead className="text-left text-zinc-400"><tr><th className="py-1 font-normal">Tamaño</th><th className="font-normal">Precio por imagen ($)</th></tr></thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.code} className="border-t border-zinc-800">
              <td className="py-1.5">{t.name}</td>
              <td><input type="number" required min={0} step={1} aria-label={`Precio de ${t.name}`} value={numberValue(t.price)} onChange={(e) => setEdit({ ...edit, [t.code]: e.target.valueAsNumber })} className={`${input} w-32 py-1`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {cheaper && <p className="text-amber-400">“{cheaper.name}” cuesta menos que un tamaño más chico. ¿Está bien?</p>}
      <SaveBar dirty={Object.keys(edit).length > 0} pending={save.isPending} saved={save.isSuccess} error={save.error} onReset={() => { setEdit({}); save.reset(); }} />
    </form>
  );
}

function ShippingForm({ options }: { options: ShippingOption[] }) {
  const refresh = useRefreshStore();
  const [edit, setEdit] = useState<ShippingUpdate | null>(null);
  const value = edit ?? options;
  const save = useMutation({
    mutationFn: () => api("/admin/store/shipping-options", { method: "PUT", json: value }),
    onSuccess: () => { setEdit(null); refresh(); },
  });
  const set = (index: number, patch: Partial<ShippingUpdate[number]>) => setEdit(value.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  function move(index: number, step: number) {
    const next = [...value];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    setEdit(next);
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3 rounded-lg border border-zinc-800 p-4 text-sm">
      <p className="text-zinc-400">Así aparecen en el carrito, en este orden. Precio 0 se muestra como “Gratis”.</p>
      <ul className="space-y-3">
        {value.map((o, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
            <input required minLength={2} maxLength={60} value={o.name} placeholder="Nombre" aria-label="Nombre de la opción" onChange={(e) => set(i, { name: e.target.value })} className={`${input} w-48`} />
            <input maxLength={200} value={o.description ?? ""} placeholder="Aclaración (opcional)" aria-label="Aclaración" onChange={(e) => set(i, { description: e.target.value })} className={`${input} min-w-48 flex-1`} />
            <label className="flex items-center gap-1">$<input type="number" required min={0} step={1} aria-label={`Precio de ${o.name}`} value={numberValue(o.price)} onChange={(e) => set(i, { price: e.target.valueAsNumber })} className={`${input} w-28`} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={o.needsAddress} onChange={(e) => set(i, { needsAddress: e.target.checked })} />Pide dirección</label>
            <span className="flex gap-1 text-zinc-400">
              <button type="button" disabled={i === 0} aria-label={`Subir ${o.name}`} onClick={() => move(i, -1)} className="px-1 disabled:opacity-30">↑</button>
              <button type="button" disabled={i === value.length - 1} aria-label={`Bajar ${o.name}`} onClick={() => move(i, 1)} className="px-1 disabled:opacity-30">↓</button>
              <button type="button" disabled={value.length === 1} aria-label={`Quitar ${o.name}`} onClick={() => setEdit(value.filter((_, j) => j !== i))} className="px-1 hover:text-red-400 disabled:opacity-30">×</button>
            </span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setEdit([...value, { name: "", price: 0, needsAddress: true }])} className="text-accent">+ Agregar opción</button>
      <SaveBar dirty={!!edit} pending={save.isPending} saved={save.isSuccess} error={save.error} onReset={() => { setEdit(null); save.reset(); }} />
    </form>
  );
}

function PickupForm() {
  const queryClient = useQueryClient();
  const info = useQuery({ queryKey: ["pickup-info"], queryFn: () => api<{ text: string }>("/admin/store/pickup-info") });
  const [edit, setEdit] = useState<string>();
  const save = useMutation({
    mutationFn: () => api<{ text: string }>("/admin/store/pickup-info", { method: "PUT", json: { text: edit ?? "" } }),
    onSuccess: (data) => { queryClient.setQueryData(["pickup-info"], data); setEdit(undefined); },
  });
  if (!info.data) return <ErrorText error={info.error} />;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3 rounded-lg border border-zinc-800 p-4 text-sm">
      <label className="block space-y-1">
        <span className="block text-zinc-400">Dirección y horarios de retiro (van en el email de “listo para retirar”)</span>
        <textarea rows={3} maxLength={500} value={edit ?? info.data.text} onChange={(e) => setEdit(e.target.value)} className={`${input} w-full`}
          placeholder="Podés pasar por… de lunes a viernes de 10 a 18." />
      </label>
      {!info.data.text && <p className="text-xs text-zinc-500">Si lo dejás vacío, el email dice que vas a contactar al cliente para coordinar.</p>}
      <SaveBar dirty={edit !== undefined && edit !== info.data.text} pending={save.isPending} saved={save.isSuccess} error={save.error} onReset={() => { setEdit(undefined); save.reset(); }} />
    </form>
  );
}
