import { Router } from "express";
import { z } from "zod";
import { prisma, type Prisma } from "../db";
import { notFound } from "../lib/http";
import { CATEGORIES } from "../services/image-index";
import { imageFile } from "../services/image-files";

export const imagesRouter = Router();

const PAGE_SIZE = 48;
const searchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

imagesRouter.get("/categories", (_req, res) => {
  res.json(Object.entries(CATEGORIES).map(([id, name]) => ({ id, name })));
});

imagesRouter.get("/", async (req, res) => {
  const { q, category, page } = searchSchema.parse(req.query);
  const words = q ? q.split(/\s+/).filter(Boolean).slice(0, 8) : [];
  const where: Prisma.SourceImageWhereInput = {
    active: true,
    ...(category ? { category } : {}),
    AND: words.map((word) => ({ name: { contains: word, mode: "insensitive" as const } })),
  };
  const [total, items] = await Promise.all([
    prisma.sourceImage.count({ where }),
    prisma.sourceImage.findMany({
      where,
      orderBy: [{ category: "asc" }, { name: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: { id: true, name: true, category: true, rarity: true, color: true, width: true, height: true },
    }),
  ]);
  res.json({ items, total, page, pageSize: PAGE_SIZE });
});

imagesRouter.get("/:id", async (req, res) => {
  const image = await prisma.sourceImage.findUnique({
    where: { id: req.params.id },
    select: { id: true, name: true, category: true, rarity: true, color: true, width: true, height: true },
  });
  if (!image) throw notFound("Imagen no encontrada");
  res.json(image);
});

imagesRouter.get("/:id/file", async (req, res) => {
  const image = await prisma.sourceImage.findUnique({ where: { id: req.params.id } });
  if (!image) throw notFound("Imagen no encontrada");
  const data = await imageFile(image);
  res.set({
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=604800",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  res.send(data);
});
