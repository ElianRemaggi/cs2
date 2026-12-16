import type { BatchStatus, OrderStatus, PrintSettings, ProductZones, ZoneId } from "@remeras/shared";
import { api } from "./api";

export type BatchRow = { id: number; status: BatchStatus; progress: number; createdAt: string; orderIds: number[]; pieces: number; lengthCm: number };
export type Sheet = { widthPx: number; heightPx: number; widthCm: number; lengthCm: number; bytes: number; pieces: number };
export type Piece = {
  id: number; zone: ZoneId; number: number; copies: number;
  xCm: number; yCm: number; widthCm: number; heightCm: number; sourceDpi: number; upscale: number;
};
export type BatchItem = {
  id: number; number: number; productName: string; size: string; quantity: number;
  color: string; colorName: string; zones: ProductZones; pieces: Piece[];
};
export type Batch = {
  id: number; status: BatchStatus; progress: number; step: string | null; error: string | null;
  settings: PrintSettings; createdAt: string; finishedAt: string | null; sheets: Sheet[];
  orders: { id: number; status: OrderStatus; customerName: string; items: BatchItem[] }[];
};

const base = "/admin/print/batches";
export const printApi = {
  list: () => api<BatchRow[]>(base),
  get: (id: string | number) => api<Batch>(`${base}/${id}`),
  create: (orderIds: number[], reprint: boolean) => api<{ id: number }>(base, { method: "POST", json: { orderIds, reprint } }),
  retry: (id: number) => api(`${base}/${id}/retry`, { method: "POST" }),
  inProduction: (id: number) => api<{ updated: number }>(`${base}/${id}/in-production`, { method: "POST" }),
  remove: (id: number) => api<void>(`${base}/${id}`, { method: "DELETE" }),
  settings: () => api<PrintSettings>("/admin/print/settings"),
  saveSettings: (json: PrintSettings) => api<PrintSettings>("/admin/print/settings", { method: "PUT", json }),
  sheetUrl: (id: number, number: number, preview = false) => `/api${base}/${id}/sheets/${number}${preview ? "?preview=1" : ""}`,
  pieceUrl: (id: number, pieceId: number) => `/api${base}/${id}/pieces/${pieceId}`,
  zipUrl: (id: number) => `/api${base}/${id}/zip`,
};

export const isWorking = (status: BatchStatus) => status === "PENDING" || status === "PROCESSING";
export const cm = (value: number) => value.toLocaleString("es-AR", { maximumFractionDigits: 1 });
