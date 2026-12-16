import path from "node:path";
import { Router } from "express";
import { designSchema, priceItem, PricingError, productZonesSchema, type PrintTier } from "@remeras/shared";
import { prisma, type Prisma } from "../db";
import { notFound } from "../lib/http";
import { catalogDir, isCatalogFile } from "../services/catalog-files";

export const catalogRouter = Router();

const productSelect = {
  id: true, slug: true, name: true, description: true, basePrice: true, modelUrl: true,
  sizes: true, colors: true, zones: true,
} as const;

catalogRouter.get("/products", async (_req, res) => {
  res.json(await prisma.product.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: productSelect }));
});

catalogRouter.get("/products/:slug", async (req, res) => {
  const product = await prisma.product.findFirst({ where: { slug: req.params.slug, active: true }, select: productSelect });
  if (!product) throw notFound("Producto no encontrado");
  res.json(product);
});

catalogRouter.get("/print-tiers", async (_req, res) => {
  res.json(await prisma.printTier.findMany({ orderBy: { maxSideCm: "asc" }, select: { code: true, name: true, maxSideCm: true, price: true } }));
});

// ---- Catálogo de remeras ya diseñadas ----

const fileUrl = (file: string) => `/api/catalog-files/${file}`;

type CatalogRow = Prisma.DesignGetPayload<{ include: { product: true; photos: true } }>;

/** Precio actual del diseño; null si ya no se puede fabricar (p. ej. cambió un rango). */
function catalogPrice(row: CatalogRow, tiers: PrintTier[]) {
  const design = designSchema.safeParse(row.data);
  if (!design.success) return null;
  try {
    return priceItem(row.product.basePrice, design.data.layers, tiers, 1, productZonesSchema.parse(row.product.zones));
  } catch (err) {
    if (err instanceof PricingError) return null;
    throw err;
  }
}

function photosOf(row: CatalogRow) {
  return [...row.photos]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((p) => ({ id: p.id, url: fileUrl(p.file), width: p.width, height: p.height }));
}

const publishedWhere = { isCatalog: true, published: true, slug: { not: null }, product: { active: true } } as const;

catalogRouter.get("/catalog", async (_req, res) => {
  const [rows, tiers] = await Promise.all([
    prisma.design.findMany({
      where: publishedWhere,
      include: { product: true, photos: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    prisma.printTier.findMany(),
  ]);
  res.json(
    rows.flatMap((row) => {
      const price = catalogPrice(row, tiers);
      if (!price) return [];
      const photos = photosOf(row);
      return [{
        id: row.id,
        slug: row.slug!,
        name: row.name ?? "Remera",
        description: row.description,
        product: { slug: row.product.slug, name: row.product.name },
        price: price.unit,
        cover: photos[0]?.url ?? (row.preview ? fileUrl(row.preview) : null),
        alt: photos[1]?.url ?? (photos[0] && row.preview ? fileUrl(row.preview) : null),
      }];
    }),
  );
});

catalogRouter.get("/catalog/:slug", async (req, res) => {
  const [row, tiers] = await Promise.all([
    prisma.design.findFirst({ where: { ...publishedWhere, slug: req.params.slug }, include: { product: true, photos: true } }),
    prisma.printTier.findMany(),
  ]);
  const price = row && catalogPrice(row, tiers);
  if (!row || !price) throw notFound("Diseño no encontrado");
  const p = row.product;
  res.json({
    id: row.id,
    slug: row.slug,
    name: row.name ?? "Remera",
    description: row.description,
    design: designSchema.parse(row.data),
    product: {
      id: p.id, slug: p.slug, name: p.name, description: p.description, basePrice: p.basePrice, modelUrl: p.modelUrl,
      sizes: p.sizes, colors: p.colors, zones: p.zones,
    },
    price,
    photos: photosOf(row),
    preview: row.preview ? fileUrl(row.preview) : null,
  });
});

catalogRouter.get("/catalog-files/:file", async (req, res) => {
  const file = req.params.file;
  if (!isCatalogFile(file)) throw notFound("Archivo no encontrado");
  res.sendFile(path.join(catalogDir(), file), {
    headers: { "Cache-Control": "public, max-age=31536000, immutable", "Cross-Origin-Resource-Policy": "same-origin" },
  }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "Archivo no encontrado" });
  });
});
