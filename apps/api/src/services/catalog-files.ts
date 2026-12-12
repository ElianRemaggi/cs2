import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { env } from "../env";
import { badRequest } from "../lib/http";

/** Fotos y renders del catálogo: storage/catalog/<nombre aleatorio>.webp */
export const catalogDir = () => path.resolve(env.STORAGE_DIR, "catalog");

const FILE_RE = /^[A-Za-z0-9_-]{8,64}\.webp$/;
export const isCatalogFile = (name: string) => FILE_RE.test(name);

/** Normaliza cualquier imagen subida (JPEG, PNG, WebP, HEIC si sharp lo soporta) a WebP de hasta 1600 px. */
export async function saveCatalogImage(input: Buffer, maxSide = 1600) {
  let out;
  try {
    out = await sharp(input, { limitInputPixels: 80_000_000 })
      .rotate() // respeta la orientación EXIF de las fotos de celular
      .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw badRequest("El archivo no es una imagen válida");
  }
  await fs.mkdir(catalogDir(), { recursive: true });
  const file = `${randomBytes(12).toString("base64url")}.webp`;
  await fs.writeFile(path.join(catalogDir(), file), out.data);
  return { file, width: out.info.width, height: out.info.height };
}

/** Render 3D enviado por el editor como data URL. */
export function saveDataUrl(dataUrl: string) {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw badRequest("Vista previa inválida");
  return saveCatalogImage(Buffer.from(match[2], "base64"), 1200);
}

export async function removeCatalogFile(file: string | null | undefined) {
  if (!file || !isCatalogFile(file)) return;
  await fs.rm(path.join(catalogDir(), file), { force: true });
}
