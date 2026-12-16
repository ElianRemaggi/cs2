import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BATCH_STATUS_LABELS, type BatchStatus, type PrintSettings } from "@remeras/shared";
import { formatDate } from "../lib/orders";
import { cm, isWorking, printApi } from "../lib/print";

const COLORS: Record<BatchStatus, string> = {
  PENDING: "bg-zinc-800 text-zinc-300",
  PROCESSING: "bg-sky-500/20 text-sky-300",
  READY: "bg-emerald-500/20 text-emerald-300",
  FAILED: "bg-red-500/20 text-red-300",
};
export const BatchBadge = ({ status }: { status: BatchStatus }) => (
  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${COLORS[status]}`}>{BATCH_STATUS_LABELS[status]}</span>
);

/** Tandas de impresión y configuración de la plancha. */
export function AdminPrint() {
  const batches = useQuery({
    queryKey: ["print-batches"], queryFn: printApi.list,
    refetchInterval: (q) => (q.state.data?.some((b) => isWorking(b.status)) ? 3000 : false),
  });
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Tandas de impresión</h2>
      {batches.error && <p className="text-sm text-red-400">{batches.error.message}</p>}
      {batches.data && !batches.data.length && (
        <p className="text-sm text-zinc-500">Todavía no hay tandas. Marcá pedidos pagados en la lista de arriba y tocá “Armar plancha”.</p>
      )}
      {!!batches.data?.length && (
        <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 text-sm">
          {batches.data.map((b) => (
            <li key={b.id}>
              <Link to={`/admin/tandas/${b.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 hover:bg-zinc-900/60">
                <span className="font-medium text-accent underline">Tanda #{b.id}</span>
                <BatchBadge status={b.status} />
                {b.status === "PROCESSING" && <span className="text-sky-300">{b.progress}%</span>}
                <span className="text-zinc-400">Pedidos {b.orderIds.map((id) => `#${id}`).join(", ")}</span>
                <span className="ml-auto text-zinc-400">{b.status === "READY" ? `${b.pieces} piezas · ${cm(b.lengthCm)} cm · ` : ""}{formatDate(b.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <SheetSettings />
    </section>
  );
}

function SheetSettings() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["print-settings"], queryFn: printApi.settings });
  const [edit, setEdit] = useState<Partial<PrintSettings>>({});
  const save = useMutation({
    mutationFn: printApi.saveSettings,
    onSuccess: (data) => {
      queryClient.setQueryData(["print-settings"], data);
      setEdit({});
    },
  });
  if (!settings.data) return null;
  const value = { ...settings.data, ...edit };
  const field = (key: "sheetWidthCm" | "maxLengthCm" | "gapCm", label: string, min: number, max: number) => (
    <label className="space-y-1">
      <span className="block text-zinc-400">{label}</span>
      <input type="number" required min={min} max={max} step="0.1" value={Number.isNaN(value[key]) ? "" : value[key]}
        onChange={(e) => setEdit({ ...edit, [key]: e.target.valueAsNumber })}
        className="w-32 rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5" />
    </label>
  );
  return (
    <details className="rounded-lg border border-zinc-800 p-3 text-sm">
      <summary className="cursor-pointer text-zinc-300">
        Plancha de {cm(settings.data.sheetWidthCm)} cm de ancho, hasta {cm(settings.data.maxLengthCm)} cm de largo
      </summary>
      <form className="flex flex-wrap items-end gap-4 pt-3" onSubmit={(e) => { e.preventDefault(); save.mutate(value); }}>
        {field("sheetWidthCm", "Ancho (cm)", 20, 160)}
        {field("maxLengthCm", "Largo máximo (cm)", 30, 500)}
        {field("gapCm", "Separación (cm)", 0, 5)}
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" checked={value.labels} onChange={(e) => setEdit({ ...edit, labels: e.target.checked })} />
          Imprimir etiquetas
        </label>
        <button disabled={!Object.keys(edit).length || save.isPending} className="rounded bg-accent px-3 py-1.5 font-semibold text-zinc-950 disabled:opacity-40">Guardar</button>
        {save.error && <p className="w-full text-red-400">{save.error.message}</p>}
        <p className="w-full text-xs text-zinc-500">Se aplica a las tandas nuevas.</p>
      </form>
    </details>
  );
}
