/** Procesa una tanda de impresión: agranda las imágenes, arma las piezas de cada prenda y las planchas. */
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {
  DEFAULT_PRINT_SETTINGS, designSchema, effectiveDpi, printSettingsSchema, productZonesSchema, upscaleFactor, ZONES,
  type DesignLayer, type PrintSettings, type ZoneId,
} from "@remeras/shared";
import { env } from "../env";
import { prisma } from "../db";
import { imageFile } from "./image-files";
import { renderZone } from "./print-pieces";
import { buildSheets, type SheetPiece } from "./print-sheet";
import { upscale } from "./upscale";

export const batchDir = (id: number) => path.resolve(env.STORAGE_DIR, "print", String(id));

/** Abreviadas para que la etiqueta no sea más ancha que las estampas chicas. */
const ZONE_SHORT: Record<ZoneId, string> = { front: "Frente", back: "Espalda", sleeveLeft: "Manga izq", sleeveRight: "Manga der" };

export async function printSettings(): Promise<PrintSettings> {
  const setting = await prisma.setting.findUnique({ where: { key: "print" } });
  const parsed = printSettingsSchema.safeParse(setting?.value);
  return parsed.success ? parsed.data : DEFAULT_PRINT_SETTINGS;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function processBatch(id: number) {
  const batch = await prisma.printBatch.findUniqueOrThrow({
    where: { id },
    include: { orders: { orderBy: { orderId: "asc" }, include: { order: { include: { items: { orderBy: { id: "asc" }, include: { product: true } } } } } } },
  });
  const settings = printSettingsSchema.parse(batch.settings);
  const dir = batchDir(id);
  // Si es un reintento, se empieza de cero (las imágenes agrandadas siguen en caché)
  await prisma.printPiece.deleteMany({ where: { batchId: id } });
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  let last = "";
  const report = async (progress: number, step: string) => {
    const key = `${Math.floor(progress)} ${step}`;
    if (key === last) return;
    last = key;
    await prisma.printBatch.update({ where: { id }, data: { progress: Math.floor(progress), step } });
  };

  const garments = batch.orders.flatMap(({ order }) => order.items.map((item, index) => ({
    item, name: `#${order.id}-${index + 1}`, where: `Pedido #${order.id}, prenda ${index + 1}`,
    design: designSchema.parse(item.design), zones: productZonesSchema.parse(item.zones ?? item.product.zones),
  })));

  // 1. Imágenes originales y cuánto hay que agrandar cada una
  const originals = new Map<string, Buffer>();
  const info = new Map<string, { width: number; category: string; name: string }>();
  const jobs = new Map<string, { imageId: string; factor: 1 | 4 | 16; where: string }>();
  const factorOf = (layer: DesignLayer) => upscaleFactor(info.get(layer.imageId)!.width, layer.widthCm);
  const rows = await prisma.sourceImage.findMany({ where: { id: { in: [...new Set(garments.flatMap((g) => g.design.layers.map((l) => l.imageId)))] } } });
  await report(0, "Buscando las imágenes");
  for (const g of garments) {
    for (const layer of g.design.layers) {
      if (!originals.has(layer.imageId)) {
        const row = rows.find((r) => r.id === layer.imageId);
        if (!row) throw new Error(`${g.where}: la imagen ${layer.imageId} ya no existe`);
        try {
          const png = await imageFile(row);
          const { width } = await sharp(png).metadata();
          originals.set(row.id, png);
          info.set(row.id, { width, category: row.category, name: row.name });
        } catch (err) {
          throw new Error(`${g.where}: no se pudo leer la imagen “${row.name}” (${message(err)})`);
        }
      }
      const factor = factorOf(layer);
      if (factor > 1) jobs.set(`${layer.imageId} ${factor}`, { imageId: layer.imageId, factor, where: g.where });
    }
  }

  // 2. Reescalado: es lo que más tarda, y queda en caché para las próximas tandas
  let done = 0;
  const weight = [...jobs.values()].reduce((sum, j) => sum + j.factor, 0);
  for (const { imageId, factor, where } of jobs.values()) {
    const { name, category } = info.get(imageId)!;
    await report((done / weight) * 75, `Mejorando la resolución de “${name}”`);
    try {
      await upscale(originals.get(imageId)!, factor, category);
    } catch (err) {
      throw new Error(`${where}: no se pudo agrandar la imagen “${name}” (${message(err)})`);
    }
    done += factor;
  }

  // 3. Piezas de cada prenda
  const sheetPieces: SheetPiece[] = [];
  for (const [index, g] of garments.entries()) {
    await report(75 + (index / garments.length) * 10, `Armando las estampas del ${g.where.toLowerCase()}`);
    const before = sheetPieces.length;
    for (const zone of ZONES) {
      const layers = g.design.layers.filter((l) => l.zone === zone);
      if (!layers.length) continue;
      const spec = g.zones[zone];
      if (!spec) throw new Error(`${g.where}: el producto no tiene la zona ${ZONE_SHORT[zone]}`);
      const pieces = await renderZone(layers, spec, originals, (layer) =>
        upscale(originals.get(layer.imageId)!, factorOf(layer), info.get(layer.imageId)!.category));
      for (const [i, piece] of pieces.entries()) {
        const used = layers.filter((l) => piece.layerIds.includes(l.id));
        const slug = `${g.name.slice(1)}-${ZONE_SHORT[zone].toLowerCase().replace(" ", "-")}-${i + 1}`;
        const file = `pedido-${slug}-talle-${g.item.size.replace(/[^\w]/g, "")}-${piece.widthCm}x${piece.heightCm}cm.png`;
        await writeFile(path.join(dir, file), piece.png);
        const row = await prisma.printPiece.create({
          data: {
            batchId: id, orderItemId: g.item.id, zone, number: i + 1, layerIds: piece.layerIds, copies: g.item.quantity,
            xCm: piece.xCm, yCm: piece.yCm, widthCm: piece.widthCm, heightCm: piece.heightCm,
            widthPx: piece.widthPx, heightPx: piece.heightPx, file,
            sourceDpi: Math.round(Math.min(...used.map((l) => effectiveDpi(info.get(l.imageId)!.width, l.widthCm)))),
            upscale: Math.max(...used.map(factorOf)),
          },
        });
        await sharp(piece.png).resize(700, 700, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dir, `pieza-${row.id}.webp`));
        sheetPieces.push({
          path: path.join(dir, file), widthPx: piece.widthPx, heightPx: piece.heightPx, copies: g.item.quantity,
          label: `${g.name} ${g.item.size} ${ZONE_SHORT[zone]} ${i + 1}`,
        });
      }
    }
    if (sheetPieces.length === before) throw new Error(`${g.where}: ninguna imagen queda dentro del área imprimible`);
  }

  // 4. Planchas
  const sheets = await buildSheets(sheetPieces, settings, dir, (n, total) => report(85 + (n / total) * 14, "Armando la plancha"));
  await prisma.printBatch.update({ where: { id }, data: { status: "READY", progress: 100, step: null, error: null, sheets, finishedAt: new Date() } });
}
