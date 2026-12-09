import { Router } from "express";
import { prisma } from "../db";
import { notFound } from "../lib/http";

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
