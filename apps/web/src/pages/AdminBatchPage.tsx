import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MIN_SOURCE_DPI, ZONE_LABELS, ZONES, type ZoneId, type ZoneSpec } from "@remeras/shared";
import { BatchBadge } from "../components/AdminPrint";
import { useAdmin } from "../lib/admin";
import { formatDate } from "../lib/orders";
import { cm, isWorking, printApi, type Batch, type BatchItem, type Piece } from "../lib/print";

/** Igual que printQuality en shared: ni agrandándola ×4 llega a una resolución aceptable. */
const isLow = (piece: Piece) => piece.sourceDpi * 4 < MIN_SOURCE_DPI;

export function AdminBatchPage() {
  const admin = useAdmin();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const batch = useQuery({
    queryKey: ["print-batch", id], queryFn: () => printApi.get(id), enabled: !!admin.data,
    refetchInterval: (q) => (q.state.data && isWorking(q.state.data.status) ? 2000 : false),
  });
  const refresh = () => {
    for (const key of ["print-batch", "print-batches", "admin-orders", "admin-order"]) queryClient.invalidateQueries({ queryKey: [key] });
  };
  const retry = useMutation({ mutationFn: printApi.retry, onSuccess: refresh });
  const produce = useMutation({ mutationFn: printApi.inProduction, onSuccess: refresh });
  const remove = useMutation({ mutationFn: printApi.remove, onSuccess: () => { refresh(); navigate("/admin"); } });

  if (admin.isLoading) return <p className="text-zinc-400">Cargando…</p>;
  if (!admin.data) return <Navigate to="/admin/login" replace />;
  if (batch.isLoading) return <p className="text-zinc-400">Cargando tanda…</p>;
  if (!batch.data) return <p className="text-zinc-400">{batch.error?.message ?? "Tanda no encontrada."}</p>;
  const b = batch.data;
  const garments = b.orders.flatMap((order) => order.items.map((item) => ({ order, item })));
  const low = garments.flatMap(({ order, item }) => item.pieces.filter(isLow).map((piece) => ({ order, item, piece })));
  const paid = b.orders.filter((o) => o.status === "PAID").length;
  const error = retry.error ?? produce.error ?? remove.error;

  return (
    <div className="space-y-6">
      <div className="space-y-6 print:hidden">
        <Link to="/admin" className="text-sm text-zinc-400 hover:text-zinc-200">← Panel</Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Tanda #{b.id}</h1>
          <BatchBadge status={b.status} />
          <span className="text-sm text-zinc-400">{formatDate(b.createdAt)}</span>
          {b.status !== "PROCESSING" && (
            <button disabled={remove.isPending} onClick={() => confirm("¿Borrar la tanda y sus archivos? Los pedidos no se tocan.") && remove.mutate(b.id)}
              className="ml-auto text-sm text-zinc-400 hover:text-red-400">Borrar tanda</button>
          )}
        </div>
        <p className="text-sm text-zinc-400">
          Pedidos{" "}
          {b.orders.map((o, i) => <span key={o.id}>{i ? ", " : ""}<Link to={`/admin/pedidos/${o.id}`} className="text-accent underline">#{o.id}</Link> {o.customerName}</span>)}
        </p>
        {error && <p className="text-sm text-red-400">{error.message}</p>}

        {isWorking(b.status) && (
          <div className="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm" role="status">
            <div className="h-2 overflow-hidden rounded bg-zinc-800"><div className="h-full bg-accent transition-all" style={{ width: `${b.progress}%` }} /></div>
            <p>{b.status === "PENDING" ? "En cola: empieza en unos segundos." : `${b.progress}% · ${b.step ?? "Procesando"}`}</p>
            <p className="text-zinc-400">Mejorar la resolución puede llevar varios minutos por imagen la primera vez. Podés cerrar esta página: sigue igual.</p>
          </div>
        )}
        {b.status === "FAILED" && (
          <div className="space-y-3 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm">
            <p className="font-semibold text-red-300">No se pudo armar la plancha</p>
            <p>{b.error}</p>
            <button disabled={retry.isPending} onClick={() => retry.mutate(b.id)} className="rounded bg-accent px-3 py-1.5 font-semibold text-zinc-950 disabled:opacity-40">Reintentar</button>
          </div>
        )}

        {b.status === "READY" && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <a href={printApi.zipUrl(b.id)} className="rounded bg-accent px-3 py-2 font-semibold text-zinc-950">Descargar todo (ZIP)</a>
              <button onClick={() => window.print()} className="rounded border border-zinc-700 px-3 py-2">Imprimir hoja de armado</button>
              {paid > 0 ? (
                <button disabled={produce.isPending} onClick={() => produce.mutate(b.id)} className="rounded border border-zinc-700 px-3 py-2 disabled:opacity-40">
                  Marcar {paid === 1 ? "1 pedido" : `${paid} pedidos`} en producción
                </button>
              ) : <span className="text-zinc-400">Ningún pedido de la tanda espera producción.</span>}
            </div>

            {low.length > 0 && (
              <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                <p className="font-semibold text-amber-300">Mirá estas estampas antes de imprimir</p>
                <p className="text-zinc-300">La imagen original es muy chica para ese tamaño. Se mejoró con IA, pero los detalles finos pueden haber cambiado.</p>
                <ul className="list-inside list-disc text-zinc-300">
                  {low.map(({ order, item, piece }) => (
                    <li key={piece.id}>#{order.id}-{item.number} {ZONE_LABELS[piece.zone]} {piece.number}: {cm(piece.widthCm)} × {cm(piece.heightCm)} cm, original a {piece.sourceDpi} dpi</li>
                  ))}
                </ul>
              </div>
            )}

            <section className="space-y-4">
              {b.sheets.map((sheet, i) => (
                <article key={i} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <h2 className="font-semibold">Plancha {i + 1}: {cm(sheet.widthCm)} × {cm(sheet.lengthCm)} cm · {sheet.pieces} piezas</h2>
                    <a href={printApi.sheetUrl(b.id, i + 1)} className="rounded border border-zinc-700 px-3 py-1.5 hover:border-accent">
                      Descargar PNG ({(sheet.bytes / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 })} MB)
                    </a>
                  </div>
                  <div className="max-h-[80vh] overflow-auto rounded-lg border border-zinc-700 bg-zinc-400">
                    <img src={printApi.sheetUrl(b.id, i + 1, true)} alt={`Vista previa de la plancha ${i + 1}`} className="w-full" />
                  </div>
                  <p className="text-xs text-zinc-500">PNG a 300 dpi ({sheet.widthPx} × {sheet.heightPx} px) con fondo transparente, sin espejar. El gris es solo de la vista previa{b.settings.labels ? ", que no muestra las etiquetas" : ""}.</p>
                </article>
              ))}
            </section>
          </>
        )}
      </div>

      {b.status === "READY" && <AssemblySheet batch={b} garments={garments} />}
    </div>
  );
}

/** Para planchar: qué estampa va en cada prenda y a qué distancia. Es lo único que sale al imprimir la página. */
function AssemblySheet({ batch, garments }: { batch: Batch; garments: { order: Batch["orders"][number]; item: BatchItem }[] }) {
  return (
    <section className="space-y-4 print:text-black">
      <h2 className="font-semibold print:text-xl">Hoja de armado<span className="hidden print:inline"> · Tanda #{batch.id}</span></h2>
      <p className="text-xs text-zinc-500 print:text-black">
        La distancia al cuello va hasta el borde de arriba de la estampa. “Centro” es la línea vertical del medio de la prenda; derecha e izquierda, como se ven de frente a esa cara.
      </p>
      {garments.map(({ order, item }) => (
        <article key={item.id} className="space-y-3 rounded-lg border border-zinc-800 p-4 print:break-inside-avoid print:border-zinc-400">
          <h3 className="flex flex-wrap items-center gap-2 font-semibold">
            #{order.id}-{item.number} · {item.quantity} × {item.productName} · talle {item.size} ·
            <span className="inline-flex items-center gap-1">
              <span className="h-4 w-4 rounded-full border border-zinc-500 [print-color-adjust:exact]" style={{ backgroundColor: item.color }} />{item.colorName}
            </span>
            <span className="font-normal text-zinc-400 print:text-black">{order.customerName}</span>
          </h3>
          <div className="flex flex-wrap gap-6">
            {ZONES.map((zone) => {
              const pieces = item.pieces.filter((p) => p.zone === zone);
              const spec = item.zones[zone];
              return spec && pieces.length ? <ZoneGuide key={zone} batchId={batch.id} zone={zone} spec={spec} color={item.color} pieces={pieces} /> : null;
            })}
          </div>
        </article>
      ))}
    </section>
  );
}

function ZoneGuide({ batchId, zone, spec, color, pieces }: { batchId: number; zone: ZoneId; spec: ZoneSpec; color: string; pieces: Piece[] }) {
  const sleeve = zone === "sleeveLeft" || zone === "sleeveRight";
  const percent = (value: number, total: number) => `${(value / total) * 100}%`;
  const horizontal = (p: Piece) => {
    const offset = p.xCm + p.widthCm / 2 - spec.widthCm / 2;
    return Math.abs(offset) < 0.15 ? "centrada" : `su centro a ${cm(Math.abs(offset))} cm a la ${offset > 0 ? "derecha" : "izquierda"} del centro`;
  };
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">{ZONE_LABELS[zone]}</p>
      <div className="relative border border-dashed border-zinc-500 [print-color-adjust:exact]"
        style={{ width: sleeve ? 110 : 190, aspectRatio: `${spec.widthCm} / ${spec.heightCm}`, backgroundColor: color }}>
        {pieces.map((p) => (
          <div key={p.id} className="absolute"
            style={{ left: percent(p.xCm, spec.widthCm), top: percent(p.yCm, spec.heightCm), width: percent(p.widthCm, spec.widthCm), height: percent(p.heightCm, spec.heightCm) }}>
            <img src={printApi.pieceUrl(batchId, p.id)} alt="" className="h-full w-full" />
            <span className="absolute -left-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-xs font-bold text-zinc-950 [print-color-adjust:exact]">{p.number}</span>
          </div>
        ))}
      </div>
      <ul className="max-w-64 space-y-1 text-xs text-zinc-300 print:text-black">
        {pieces.map((p) => (
          <li key={p.id}>
            <strong>{p.number}.</strong> {cm(p.widthCm)} × {cm(p.heightCm)} cm, a {cm(p.yCm + (spec.collarOffsetCm ?? 0))} cm
            {spec.collarOffsetCm === undefined ? " del borde de arriba del área" : " del cuello"}, {horizontal(p)}
          </li>
        ))}
      </ul>
    </div>
  );
}
