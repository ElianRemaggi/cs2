/**
 * Índice de imágenes estampables: lee los JSON de CSGO-API (nombres, rareza, URL)
 * y, si el clon de counter-strike-image-tracker tiene el archivo, lo prefiere localmente.
 * Reemplaza a la carga en el navegador que hacía la galería original (public/catalog.js).
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { env } from "../env";
import { prisma } from "../db";

export const CATEGORIES: Record<string, string> = {
  skins: "Skins",
  stickers: "Stickers",
  agents: "Agentes",
  patches: "Parches",
  graffiti: "Grafitis",
  keychains: "Llaveros",
  collectibles: "Coleccionables",
  music_kits: "Kits de música",
  crates: "Cajas y cápsulas",
  collections: "Colecciones",
  base_weapons: "Armas",
  pets: "Mascotas",
  keys: "Llaves",
  map_graffiti: "Grafitis de mapas",
};

/** Categorías que no salen de CSGO-API sino de carpetas locales. */
const LOCAL_CATEGORIES = new Set(["map_graffiti"]);

export const dataDir = () => path.resolve(env.DATA_DIR);
export const trackerStatic = () => path.join(dataDir(), "counter-strike-image-tracker/static");
const apiDir = () => path.join(dataDir(), "CSGO-API/public/api/en");
/** PNG de los grafitis de los mapas, exportados de los archivos del juego (nombre: "<mapa>__<textura>.png"). */
export const mapGraffitiDir = () => path.join(dataDir(), "cs2-grafitis-mapas/color");

const MAP_NAMES: Record<string, string> = {
  de_overpass: "Overpass", de_mirage: "Mirage", de_cache: "Cache", de_inferno: "Inferno",
  de_train: "Train", de_dust2: "Dust II", de_nuke: "Nuke", cs_italy: "Italy", decals: "Varios",
};
/** Nombres a mano para los que homenajean jugadas conocidas. */
const GRAFFITI_NAMES: Record<string, string> = {
  graffiti_molatov_defuse: "olofmeister · defuse entre las llamas",
  graffiti_noscope_4k: "AWP con alas · noscope",
};

function mapGraffitiName(file: string) {
  const [map, raw = map] = file.replace(/\.png$/i, "").split("__");
  const base = raw.replace(/_(color|decal|trans)$/i, "");
  const label = GRAFFITI_NAMES[base] ?? base
    .replace(/^(overpass|train|inferno|italy|ch2|rush)_/i, "")
    .replace(/^(graffiti|decalgraffiti)_?/i, "")
    .replace(/_/g, " ")
    .trim();
  return `${MAP_NAMES[map] ?? map} · ${label || base}`;
}

async function mapGraffitiRows(): Promise<Row[]> {
  const files = await readdir(mapGraffitiDir()).catch(() => [] as string[]);
  return files.filter((f) => /\.png$/i.test(f)).map((file) => ({
    id: `map_graffiti:${file.replace(/\.png$/i, "")}`,
    name: mapGraffitiName(file),
    category: "map_graffiti",
    rarity: null,
    color: null,
    localPath: file,
    remoteUrl: null,
  }));
}

/** Misma normalización que la galería original: ruta de recurso sin prefijo ni extensión. */
const cleanPath = (p: string) =>
  p
    .replace(/^\/+/, "")
    .replace(/^(?:panorama\/images|materials\/models\/weapons\/customization)\//, "")
    .replace(/(?:_png)?\.(?:png|webp|svg|avif|jpg|jpeg|gif)$|\.v(?:mat|tex)(?:_c)?$/i, "");

async function listFiles(folder: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries) {
    const key = prefix + entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(folder, entry.name), key + "/")));
    else if (/\.(png|webp)$/i.test(entry.name)) out.push(key);
  }
  return out;
}

/** URL remota → archivo local del rastreador, cuando existe. */
async function localByUrl() {
  const root = trackerStatic();
  const files = await listFiles(path.join(root, "panorama/images"), "panorama/images/");
  const byKey = new Map(files.map((f) => [cleanPath(f), f]));
  const map = new Map<string, string>();
  try {
    const index = JSON.parse(await readFile(path.join(root, "images.json"), "utf8")) as Record<string, unknown>;
    for (const [key, url] of Object.entries(index)) {
      const local = byKey.get(cleanPath(key));
      if (typeof url === "string" && local) map.set(url, local);
    }
  } catch {
    console.warn("Índice: no se encontró images.json del rastreador; se usan solo URLs remotas");
  }
  return map;
}

type Row = {
  id: string;
  name: string;
  category: string;
  rarity: string | null;
  color: string | null;
  localPath: string | null;
  remoteUrl: string | null;
};

type ApiItem = { id?: unknown; name?: unknown; image?: unknown; rarity?: { name?: unknown; color?: unknown } };

export async function buildImageIndex() {
  const started = Date.now();
  const locals = await localByUrl();
  const rows = new Map<string, Row>();
  for (const category of Object.keys(CATEGORIES)) {
    if (LOCAL_CATEGORIES.has(category)) continue;
    let data: unknown;
    try {
      data = JSON.parse(await readFile(path.join(apiDir(), category + ".json"), "utf8"));
    } catch {
      console.warn(`Índice: falta ${category}.json en CSGO-API`);
      continue;
    }
    const items = (Array.isArray(data) ? data : Object.values(data as object)) as ApiItem[];
    for (const item of items) {
      if (typeof item?.image !== "string" || typeof item.name !== "string" || item.id == null) continue;
      const id = `${category}:${String(item.id)}`;
      rows.set(id, {
        id,
        name: item.name,
        category,
        rarity: typeof item.rarity?.name === "string" ? item.rarity.name : null,
        color: typeof item.rarity?.color === "string" ? item.rarity.color : null,
        localPath: locals.get(item.image) ?? null,
        remoteUrl: item.image,
      });
    }
  }
  for (const row of await mapGraffitiRows()) rows.set(row.id, row);
  if (!rows.size) {
    console.warn("Índice: no se encontraron imágenes; ¿están clonados los repos en DATA_DIR?");
    return { total: 0, created: 0, updated: 0 };
  }

  const existing = new Map(
    (await prisma.sourceImage.findMany({ select: { id: true, name: true, localPath: true, remoteUrl: true, active: true } }))
      .map((r) => [r.id, r]),
  );
  const toCreate = [...rows.values()].filter((r) => !existing.has(r.id));
  for (let i = 0; i < toCreate.length; i += 5000) {
    await prisma.sourceImage.createMany({ data: toCreate.slice(i, i + 5000), skipDuplicates: true });
  }
  let updated = 0;
  for (const row of rows.values()) {
    const old = existing.get(row.id);
    if (!old || (old.name === row.name && old.localPath === row.localPath && old.remoteUrl === row.remoteUrl && old.active)) continue;
    // Si cambió el archivo, las dimensiones guardadas dejan de valer
    const fileChanged = old.localPath !== row.localPath || old.remoteUrl !== row.remoteUrl;
    await prisma.sourceImage.update({
      where: { id: row.id },
      data: { ...row, active: true, ...(fileChanged ? { width: null, height: null } : {}) },
    });
    updated++;
  }
  const gone = [...existing.keys()].filter((id) => !rows.has(id));
  if (gone.length) await prisma.sourceImage.updateMany({ where: { id: { in: gone } }, data: { active: false } });
  const result = { total: rows.size, created: toCreate.length, updated, disabled: gone.length };
  console.log(`Índice de imágenes: ${JSON.stringify(result)} en ${Date.now() - started} ms`);
  return result;
}
