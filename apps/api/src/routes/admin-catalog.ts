import express, { Router } from "express";
import { z } from "zod";
import { designSchema } from "@remeras/shared";
import { prisma } from "../db";
import { badRequest, notFound } from "../lib/http";
import { activeImages, designProblem } from "../services/orders";
import { removeCatalogFile, saveCatalogImage, saveDataUrl } from "../services/catalog-files";

/** ABM del catálogo de remeras ya diseñadas (montado detrás de requireAdmin). */
export const adminCatalogRouter = Router();

const MAX_PHOTOS = 12;
const fileUrl = (file: string) => `/api/catalog-files/${file}`;
const idSchema = z.coerce.number().int().positive();

function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "remera";
}

async function uniqueSlug(name: string, exceptId?: number) {
  const base = slugify(name);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = await prisma.design.findFirst({ where: { slug, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
    if (!taken) return slug;
  }
}

/** El diseño tiene que poder fabricarse tal cual con su producto. */
async function checkDesign(data: z.infer<typeof designSchema>) {
  const product = await prisma.product.findUnique({ where: { id: data.productId } });
  if (!product) throw badRequest("Producto no encontrado");
  const problem = designProblem(data, product, await activeImages(data.layers.map((l) => l.imageId)));
  if (problem) throw badRequest(`El diseño no es válido: ${problem}`);
}

async function load(id: number) {
  const row = await prisma.design.findFirst({
    where: { id, isCatalog: true },
    include: { product: { select: { id: true, slug: true, name: true } }, photos: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
  });
  if (!row) throw notFound("Diseño no encontrado");
  return {
    id: row.id,
    slug: row.slug,
    name: row.name ?? "",
    description: row.description,
    published: row.published,
    sortOrder: row.sortOrder,
    design: designSchema.parse(row.data),
    product: row.product,
    preview: row.preview ? fileUrl(row.preview) : null,
    photos: row.photos.map((p) => ({ id: p.id, url: fileUrl(p.file), width: p.width, height: p.height })),
    updatedAt: row.updatedAt,
  };
}

adminCatalogRouter.get("/", async (_req, res) => {
  const rows = await prisma.design.findMany({
    where: { isCatalog: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    include: { product: { select: { name: true } }, photos: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: 1 }, _count: { select: { photos: true } } },
  });
  res.json(rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name ?? "",
    published: r.published,
    sortOrder: r.sortOrder,
    productName: r.product.name,
    photoCount: r._count.photos,
    cover: r.photos[0] ? fileUrl(r.photos[0].file) : r.preview ? fileUrl(r.preview) : null,
  })));
});

adminCatalogRouter.get("/:id", async (req, res) => {
  res.json(await load(idSchema.parse(req.params.id)));
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  design: designSchema,
  /** Render 3D del editor (data URL) */
  preview: z.string().max(900_000).optional(),
});

/** Crea un diseño de catálogo desde el editor (queda sin publicar). */
adminCatalogRouter.post("/", async (req, res) => {
  const input = createSchema.parse(req.body);
  await checkDesign(input.design);
  const preview = input.preview ? (await saveDataUrl(input.preview)).file : null;
  const row = await prisma.design.create({
    data: {
      productId: input.design.productId,
      name: input.name,
      slug: await uniqueSlug(input.name),
      data: input.design,
      isCatalog: true,
      published: false,
      preview,
    },
  });
  res.status(201).json(await load(row.id));
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Solo minúsculas, números y guiones").max(60).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  published: z.boolean().optional(),
  sortOrder: z.number().int().min(-1000).max(1000).optional(),
  design: designSchema.optional(),
  preview: z.string().max(900_000).optional(),
});

adminCatalogRouter.patch("/:id", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const input = updateSchema.parse(req.body);
  const before = await prisma.design.findFirst({ where: { id, isCatalog: true } });
  if (!before) throw notFound("Diseño no encontrado");
  if (input.design) await checkDesign(input.design);
  const preview = input.preview ? (await saveDataUrl(input.preview)).file : undefined;
  await prisma.design.update({
    where: { id },
    data: {
      name: input.name,
      slug: input.slug ? await uniqueSlug(input.slug, id) : undefined,
      description: input.description === undefined ? undefined : input.description || null,
      published: input.published,
      sortOrder: input.sortOrder,
      ...(input.design ? { data: input.design, productId: input.design.productId } : {}),
      ...(preview ? { preview } : {}),
    },
  });
  if (preview) await removeCatalogFile(before.preview);
  res.json(await load(id));
});

adminCatalogRouter.delete("/:id", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const row = await prisma.design.findFirst({ where: { id, isCatalog: true }, include: { photos: true } });
  if (!row) throw notFound("Diseño no encontrado");
  await prisma.design.delete({ where: { id } });
  await Promise.all([removeCatalogFile(row.preview), ...row.photos.map((p) => removeCatalogFile(p.file))]);
  res.status(204).end();
});

/** Sube una foto: el cuerpo es el archivo tal cual (Content-Type image/*). */
adminCatalogRouter.post("/:id/photos", express.raw({ type: "image/*", limit: "25mb" }), async (req, res) => {
  const id = idSchema.parse(req.params.id);
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest("Mandá una imagen (JPEG, PNG o WebP)");
  const design = await prisma.design.findFirst({ where: { id, isCatalog: true }, include: { _count: { select: { photos: true } } } });
  if (!design) throw notFound("Diseño no encontrado");
  if (design._count.photos >= MAX_PHOTOS) throw badRequest(`Máximo ${MAX_PHOTOS} fotos por diseño`);
  const saved = await saveCatalogImage(req.body);
  const last = await prisma.designPhoto.aggregate({ where: { designId: id }, _max: { sortOrder: true } });
  await prisma.designPhoto.create({ data: { designId: id, ...saved, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  res.status(201).json(await load(id));
});

/** Reordena las fotos: la primera es la portada. */
adminCatalogRouter.put("/:id/photos/order", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { ids } = z.object({ ids: z.array(z.number().int().positive()).max(MAX_PHOTOS) }).parse(req.body);
  const photos = await prisma.designPhoto.findMany({ where: { designId: id }, select: { id: true } });
  if (photos.length !== ids.length || !photos.every((p) => ids.includes(p.id))) throw badRequest("Lista de fotos inválida");
  await prisma.$transaction(ids.map((photoId, i) => prisma.designPhoto.update({ where: { id: photoId }, data: { sortOrder: i } })));
  res.json(await load(id));
});

adminCatalogRouter.delete("/:id/photos/:photoId", async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const photo = await prisma.designPhoto.findFirst({ where: { id: idSchema.parse(req.params.photoId), designId: id } });
  if (!photo) throw notFound("Foto no encontrada");
  await prisma.designPhoto.delete({ where: { id: photo.id } });
  await removeCatalogFile(photo.file);
  res.json(await load(id));
});
