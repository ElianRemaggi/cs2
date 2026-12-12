import type { Design, PriceBreakdown } from "@remeras/shared";
import { api, type Product } from "./api";

export type Photo = { id: number; url: string; width: number; height: number };

export type CatalogCard = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  product: { slug: string; name: string };
  price: number;
  cover: string | null;
  /** Segunda imagen que aparece al pasar el mouse */
  alt: string | null;
};

export type CatalogItem = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  design: Design;
  product: Product;
  price: PriceBreakdown;
  photos: Photo[];
  preview: string | null;
};

export type AdminCatalogRow = {
  id: number;
  slug: string | null;
  name: string;
  published: boolean;
  sortOrder: number;
  productName: string;
  photoCount: number;
  cover: string | null;
};

export type AdminCatalogItem = {
  id: number;
  slug: string | null;
  name: string;
  description: string | null;
  published: boolean;
  sortOrder: number;
  design: Design;
  product: { id: number; slug: string; name: string };
  preview: string | null;
  photos: Photo[];
  updatedAt: string;
};

export const adminCatalog = {
  list: () => api<AdminCatalogRow[]>("/admin/catalog"),
  get: (id: number) => api<AdminCatalogItem>(`/admin/catalog/${id}`),
  create: (body: { name: string; design: Design; preview?: string }) =>
    api<AdminCatalogItem>("/admin/catalog", { method: "POST", json: body }),
  update: (id: number, body: Partial<Pick<AdminCatalogItem, "name" | "slug" | "description" | "published" | "sortOrder" | "design">> & { preview?: string }) =>
    api<AdminCatalogItem>(`/admin/catalog/${id}`, { method: "PATCH", json: body }),
  remove: (id: number) => api<void>(`/admin/catalog/${id}`, { method: "DELETE" }),
  upload: (id: number, file: File) =>
    api<AdminCatalogItem>(`/admin/catalog/${id}/photos`, { method: "POST", body: file, headers: { "Content-Type": file.type || "image/jpeg" } }),
  reorder: (id: number, ids: number[]) => api<AdminCatalogItem>(`/admin/catalog/${id}/photos/order`, { method: "PUT", json: { ids } }),
  removePhoto: (id: number, photoId: number) => api<AdminCatalogItem>(`/admin/catalog/${id}/photos/${photoId}`, { method: "DELETE" }),
};
