import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ZONE_LABELS } from "@remeras/shared";
import { useAdmin } from "../lib/admin";
import { adminCatalog, type AdminCatalogItem } from "../lib/catalog";
import { writeDraft } from "../lib/design";

export function AdminCatalogPage() {
  const admin = useAdmin();
  const id = Number(useParams().id);
  const item = useQuery({ queryKey: ["admin-catalog", id], queryFn: () => adminCatalog.get(id), enabled: !!admin.data && id > 0 });

  if (admin.isLoading) return <p className="text-zinc-400">Cargando…</p>;
  if (!admin.data) return <Navigate to="/admin/login" replace />;
  if (item.isLoading) return <p className="text-zinc-400">Cargando…</p>;
  if (!item.data) return <p className="text-red-400">Diseño no encontrado. <Link to="/admin" className="underline">Volver</Link></p>;
  return <Editor key={item.data.id} item={item.data} />;
}

function Editor({ item }: { item: AdminCatalogItem }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ name: item.name, slug: item.slug ?? "", description: item.description ?? "", sortOrder: item.sortOrder });
  const [uploading, setUploading] = useState<{ done: number; total: number }>();
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  useEffect(() => setSaved(false), [form]);

  const apply = (next: AdminCatalogItem) => {
    queryClient.setQueryData(["admin-catalog", item.id], next);
    queryClient.invalidateQueries({ queryKey: ["admin-catalog-list"] });
    queryClient.invalidateQueries({ queryKey: ["catalog"] });
  };
  const run = useMutation({
    mutationFn: (fn: () => Promise<AdminCatalogItem>) => fn(),
    onMutate: () => setError(undefined),
    onSuccess: apply,
    onError: (err) => setError(err.message),
  });
  const remove = useMutation({
    mutationFn: () => adminCatalog.remove(item.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-catalog-list"] });
      queryClient.invalidateQueries({ queryKey: ["catalog"] });
      navigate("/admin");
    },
    onError: (err) => setError(err.message),
  });

  function saveForm(e: React.FormEvent) {
    e.preventDefault();
    run.mutate(() => adminCatalog.update(item.id, {
      name: form.name,
      slug: form.slug || undefined,
      description: form.description || null,
      sortOrder: form.sortOrder,
    }), {
      onSuccess: (next) => {
        setForm({ name: next.name, slug: next.slug ?? "", description: next.description ?? "", sortOrder: next.sortOrder });
        setTimeout(() => setSaved(true));
      },
    });
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError(undefined);
    const list = [...files];
    setUploading({ done: 0, total: list.length });
    try {
      for (const [i, file] of list.entries()) {
        apply(await adminCatalog.upload(item.id, file));
        setUploading({ done: i + 1, total: list.length });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo subir la foto");
    } finally {
      setUploading(undefined);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function move(photoId: number, step: -1 | 1) {
    const ids = item.photos.map((p) => p.id);
    const i = ids.indexOf(photoId);
    const j = i + step;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run.mutate(() => adminCatalog.reorder(item.id, ids));
  }

  function editDesign() {
    writeDraft(item.design.productId, { color: item.design.color, layers: item.design.layers });
    navigate(`/disenar/${item.product.slug}?catalogo=${item.id}`);
  }

  const zones = [...new Set(item.design.layers.map((l) => l.zone))];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/admin" className="text-sm text-zinc-400 hover:text-zinc-200">← Panel</Link>
          <h1 className="text-2xl font-bold">{item.name}</h1>
          <p className="text-sm text-zinc-400">
            {item.product.name} · {item.design.layers.length} imágenes en {zones.map((z) => ZONE_LABELS[z].toLowerCase()).join(", ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${item.published ? "bg-emerald-500/20 text-emerald-300" : "bg-zinc-800 text-zinc-400"}`}>
            {item.published ? "Publicado" : "Borrador"}
          </span>
          {item.published && item.slug && <Link to={`/catalogo/${item.slug}`} className="text-sm text-accent underline">Ver en la tienda</Link>}
          <button
            onClick={() => run.mutate(() => adminCatalog.update(item.id, { published: !item.published }))}
            disabled={run.isPending}
            className={`rounded px-3 py-1.5 text-sm font-semibold ${item.published ? "border border-zinc-700" : "bg-accent text-zinc-950"}`}
          >
            {item.published ? "Despublicar" : "Publicar"}
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}

      <div className="grid gap-8 lg:grid-cols-2">
        <form onSubmit={saveForm} className="space-y-3 text-sm">
          <h2 className="font-semibold">Datos</h2>
          <label className="block space-y-1">
            <span className="text-zinc-300">Nombre</span>
            <input required minLength={2} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5" />
          </label>
          <label className="block space-y-1">
            <span className="text-zinc-300">URL</span>
            <div className="flex items-center gap-1 text-zinc-500">
              /catalogo/
              <input value={form.slug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Minúsculas, números y guiones"
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
            </div>
          </label>
          <label className="block space-y-1">
            <span className="text-zinc-300">Descripción</span>
            <textarea rows={5} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5" />
          </label>
          <label className="block space-y-1">
            <span className="text-zinc-300">Orden (menor aparece primero)</span>
            <input type="number" min={-1000} max={1000} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })}
              className="w-28 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5" />
          </label>
          <div className="flex items-center gap-3">
            <button disabled={run.isPending} className="rounded bg-accent px-3 py-2 font-semibold text-zinc-950 disabled:opacity-50">Guardar</button>
            {saved && <span className="text-emerald-400">Guardado</span>}
          </div>
        </form>

        <section className="space-y-3 text-sm">
          <h2 className="font-semibold">Diseño</h2>
          {item.preview
            ? <img src={item.preview} alt="Vista 3D" className="max-h-80 rounded-lg bg-zinc-900" />
            : <p className="text-zinc-500">Sin vista previa.</p>}
          <button onClick={editDesign} className="rounded border border-zinc-700 px-3 py-2 hover:border-accent hover:text-accent">
            Editar diseño en el editor 3D
          </button>
          <p className="text-xs text-zinc-500">El precio se calcula solo: prenda + rango de cada imagen.</p>
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Fotos ({item.photos.length})</h2>
            <p className="text-xs text-zinc-500">La primera es la portada y la segunda aparece al pasar el mouse. Si no hay fotos se usa la vista 3D.</p>
          </div>
          <label className={`cursor-pointer rounded bg-accent px-3 py-2 text-sm font-semibold text-zinc-950 ${uploading ? "pointer-events-none opacity-50" : ""}`}>
            {uploading ? `Subiendo ${uploading.done}/${uploading.total}…` : "+ Subir fotos"}
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden"
              onChange={(e) => upload(e.target.files)} />
          </label>
        </div>
        {!item.photos.length && <p className="text-sm text-zinc-500">Todavía no hay fotos. Subí fotos reales de la remera (JPEG, PNG o WebP).</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {item.photos.map((photo, i) => (
            <li key={photo.id} className="space-y-1">
              <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-zinc-900">
                <img src={photo.url} alt="" className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute left-2 top-2 rounded bg-accent px-1.5 text-xs font-semibold text-zinc-950">Portada</span>}
              </div>
              <div className="flex justify-between text-sm">
                <div className="flex gap-1">
                  <button aria-label="Mover antes" disabled={i === 0 || run.isPending} onClick={() => move(photo.id, -1)}
                    className="rounded px-2 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30">←</button>
                  <button aria-label="Mover después" disabled={i === item.photos.length - 1 || run.isPending} onClick={() => move(photo.id, 1)}
                    className="rounded px-2 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30">→</button>
                </div>
                <button
                  onClick={() => confirm("¿Borrar esta foto?") && run.mutate(() => adminCatalog.removePhoto(item.id, photo.id))}
                  className="rounded px-2 text-zinc-400 hover:bg-zinc-800 hover:text-red-400">Borrar</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-t border-zinc-800 pt-4">
        <button
          onClick={() => confirm(`¿Borrar «${item.name}» del catálogo? Se borran también sus fotos.`) && remove.mutate()}
          className="rounded border border-red-900 px-3 py-1.5 text-sm text-red-400 hover:bg-red-950"
        >
          Borrar del catálogo
        </button>
      </section>
    </div>
  );
}
