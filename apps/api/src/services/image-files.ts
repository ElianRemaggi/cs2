/**
 * Archivo de una imagen del índice, siempre servido desde nuestro origen:
 * así el editor 3D puede usarla en un canvas sin problemas de CORS y el worker
 * de impresión la lee del disco. Las remotas se descargan una vez y quedan en caché.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { env } from "../env";
import { prisma, type SourceImage } from "../db";
import { notFound } from "../lib/http";
import { mapGraffitiDir, trackerStatic } from "./image-index";

const ALLOWED_HOSTS = [/(^|\.)steamstatic\.com$/, /^raw\.githubusercontent\.com$/, /(^|\.)steamcommunity\.com$/];
const MAX_BYTES = 15 * 1024 * 1024;

const cacheDir = () => path.resolve(env.STORAGE_DIR, "cache/images");
const inflight = new Map<string, Promise<Buffer>>();

async function readLocal(image: SourceImage, rel: string) {
  const root = await realpath(image.category === "map_graffiti" ? mapGraffitiDir() : trackerStatic());
  const target = await realpath(path.join(root, rel));
  if (!target.startsWith(root + path.sep)) throw notFound();
  return readFile(target);
}

async function download(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.some((re) => re.test(parsed.hostname))) {
    throw notFound("Origen de imagen no permitido");
  }
  const res = await fetch(parsed, { signal: AbortSignal.timeout(30_000), redirect: "follow" });
  if (!res.ok) throw notFound(`La imagen remota respondió ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw notFound("Imagen remota demasiado grande");
  return buf;
}

/** Devuelve la imagen en PNG (formato uniforme para canvas y para imprimir). */
export async function imageFile(image: SourceImage): Promise<Buffer> {
  const file = path.join(cacheDir(), createHash("sha1").update(image.id).digest("hex") + ".png");
  try {
    return await readFile(file);
  } catch {
    // no está en caché
  }
  let job = inflight.get(image.id);
  if (!job) {
    job = (async () => {
      const raw = image.localPath ? await readLocal(image, image.localPath) : image.remoteUrl ? await download(image.remoteUrl) : null;
      if (!raw) throw notFound();
      const { data, info } = await sharp(raw).png().toBuffer({ resolveWithObject: true });
      await mkdir(cacheDir(), { recursive: true });
      await writeFile(file + ".tmp", data);
      await rename(file + ".tmp", file);
      if (image.width !== info.width || image.height !== info.height) {
        await prisma.sourceImage.update({ where: { id: image.id }, data: { width: info.width, height: info.height } });
      }
      return data;
    })().finally(() => inflight.delete(image.id));
    inflight.set(image.id, job);
  }
  return job;
}
