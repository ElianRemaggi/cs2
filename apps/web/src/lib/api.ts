export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string[]>) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch("/api" + path, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Error inesperado", data.fields);
  return data as T;
}

export const imageUrl = (id: string) => `/api/images/${encodeURIComponent(id)}/file`;

export type ImageSummary = {
  id: string;
  name: string;
  category: string;
  rarity: string | null;
  color: string | null;
  width: number | null;
  height: number | null;
};
export type ImagePage = { items: ImageSummary[]; total: number; page: number; pageSize: number };
export type Category = { id: string; name: string };

import type { ProductColor, ProductZones, PrintTier } from "@remeras/shared";

export type Product = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  basePrice: number;
  modelUrl: string | null;
  sizes: string[];
  colors: ProductColor[];
  zones: ProductZones;
};
export type { PrintTier };

export const money = (value: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(value);
