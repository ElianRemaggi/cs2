/**
 * Estampas de una zona: las imágenes que se tocan forman una sola pieza, recortada a lo que se ve.
 * Las medidas son las del editor (ver drawZone en ShirtViewer.tsx): centro en cm, giro horario,
 * orden de capas y recorte al borde del área imprimible.
 */
import sharp from "sharp";
import { cmToPx, PRINT_DPI, pxToCm, type DesignLayer, type ZoneSpec } from "@remeras/shared";

/** Celdas por cm de las máscaras con las que se decide qué imágenes se tocan. */
const CELLS = 10;
/** Imágenes a menos de 2 mm van juntas: no se podrían cortar por separado. */
const TOUCH_CELLS = 2;
/** Por debajo de esta opacidad (sobre 255) se considera transparente y no se imprime. */
export const MIN_ALPHA = 10;

export type RenderedPiece = {
  layerIds: string[];
  png: Buffer;
  widthPx: number;
  heightPx: number;
  /** Esquina superior izquierda dentro del área */
  xCm: number;
  yCm: number;
  widthCm: number;
  heightCm: number;
};
type Mask = { data: Uint8Array; left: number; top: number; right: number; bottom: number };

/** Celdas del área donde la capa tiene algo visible, o null si no se ve nada. */
async function layerMask(layer: DesignLayer, spec: ZoneSpec, png: Buffer): Promise<Mask | null> {
  const w = Math.max(1, Math.round(layer.widthCm * CELLS));
  const h = Math.max(1, Math.round(layer.heightCm * CELLS));
  const { data: alpha } = await sharp(png).ensureAlpha().extractChannel(3).resize(w, h, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const cols = Math.ceil(spec.widthCm * CELLS);
  const rows = Math.ceil(spec.heightCm * CELLS);
  const data = new Uint8Array(cols * rows);
  const rad = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const box = { left: cols, top: rows, right: -1, bottom: -1 };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      // Del área a la imagen: se deshace el giro alrededor del centro
      const dx = x + 0.5 - layer.x * CELLS;
      const dy = y + 0.5 - layer.y * CELLS;
      const u = Math.floor(dx * cos + dy * sin + w / 2);
      const v = Math.floor(-dx * sin + dy * cos + h / 2);
      if (u < 0 || v < 0 || u >= w || v >= h || alpha[v * w + u] < MIN_ALPHA) continue;
      data[y * cols + x] = 1;
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
  }
  return box.right < 0 ? null : { data, ...box };
}

function touches(a: Mask, b: Mask, cols: number, rows: number) {
  if (a.left - TOUCH_CELLS > b.right || b.left - TOUCH_CELLS > a.right || a.top - TOUCH_CELLS > b.bottom || b.top - TOUCH_CELLS > a.bottom) return false;
  for (let y = a.top; y <= a.bottom; y++) {
    for (let x = a.left; x <= a.right; x++) {
      if (!a.data[y * cols + x]) continue;
      for (let ny = Math.max(0, y - TOUCH_CELLS); ny <= Math.min(rows - 1, y + TOUCH_CELLS); ny++) {
        for (let nx = Math.max(0, x - TOUCH_CELLS); nx <= Math.min(cols - 1, x + TOUCH_CELLS); nx++) {
          if (b.data[ny * cols + nx]) return true;
        }
      }
    }
  }
  return false;
}

/** Agrupa las capas que se tocan, directa o indirectamente, conservando el orden en que se apilan. */
export async function groupLayers(layers: readonly DesignLayer[], spec: ZoneSpec, images: ReadonlyMap<string, Buffer>) {
  const cols = Math.ceil(spec.widthCm * CELLS);
  const rows = Math.ceil(spec.heightCm * CELLS);
  const visible: { layer: DesignLayer; mask: Mask; group: number }[] = [];
  for (const layer of layers) {
    const mask = await layerMask(layer, spec, images.get(layer.imageId)!);
    if (!mask) continue;
    const entry = { layer, mask, group: visible.length };
    for (const other of visible) {
      if (other.group === entry.group || !touches(mask, other.mask, cols, rows)) continue;
      const merged = other.group;
      const own = entry.group;
      entry.group = merged;
      for (const v of visible) if (v.group === own) v.group = merged;
    }
    visible.push(entry);
  }
  return [...new Set(visible.map((v) => v.group))].map((group) => visible.filter((v) => v.group === group));
}

/** Dibuja una capa en su tamaño final y la devuelve recortada a la región (px del área), o null si queda afuera. */
async function placeLayer(layer: DesignLayer, png: Buffer, region: { left: number; top: number; width: number; height: number }) {
  let image = sharp(png).ensureAlpha().resize(Math.max(1, cmToPx(layer.widthCm)), Math.max(1, cmToPx(layer.heightCm)), { fit: "fill", kernel: "lanczos3" });
  if (layer.rotation % 360) {
    image = sharp(await image.png({ compressionLevel: 1 }).toBuffer()).rotate(layer.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
  }
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const x = Math.round((layer.x / 2.54) * PRINT_DPI - info.width / 2) - region.left;
  const y = Math.round((layer.y / 2.54) * PRINT_DPI - info.height / 2) - region.top;
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const width = Math.min(region.width, x + info.width) - left;
  const height = Math.min(region.height, y + info.height) - top;
  if (width <= 0 || height <= 0) return null;
  const raw = { width: info.width, height: info.height, channels: 4 as const };
  const input = await sharp(data, { raw }).extract({ left: left - x, top: top - y, width, height }).raw().toBuffer();
  return { input, raw: { width, height, channels: 4 as const }, left, top };
}

/** Piezas de una zona, listas para imprimir a 300 dpi. `originals` decide la forma; `sources` trae las agrandadas. */
export async function renderZone(
  layers: readonly DesignLayer[], spec: ZoneSpec,
  originals: ReadonlyMap<string, Buffer>, source: (layer: DesignLayer) => Promise<Buffer>,
): Promise<RenderedPiece[]> {
  const zoneW = cmToPx(spec.widthCm);
  const zoneH = cmToPx(spec.heightCm);
  const pieces: RenderedPiece[] = [];
  for (const group of await groupLayers(layers, spec, originals)) {
    // Región aproximada según las máscaras, con margen; después se recorta al píxel
    const margin = 3;
    const px = (cells: number) => cmToPx(cells / CELLS);
    const left = Math.max(0, px(Math.min(...group.map((g) => g.mask.left)) - margin));
    const top = Math.max(0, px(Math.min(...group.map((g) => g.mask.top)) - margin));
    const right = Math.min(zoneW, px(Math.max(...group.map((g) => g.mask.right)) + 1 + margin));
    const bottom = Math.min(zoneH, px(Math.max(...group.map((g) => g.mask.bottom)) + 1 + margin));
    const region = { left, top, width: right - left, height: bottom - top };
    const inputs = [];
    for (const { layer } of group) {
      const placed = await placeLayer(layer, await source(layer), region);
      if (placed) inputs.push(placed);
    }
    const { data } = await sharp({ create: { width: region.width, height: region.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(inputs).raw().toBuffer({ resolveWithObject: true });

    let x0 = region.width, y0 = region.height, x1 = -1, y1 = -1;
    for (let y = 0; y < region.height; y++) {
      for (let x = 0; x < region.width; x++) {
        const i = (y * region.width + x) * 4;
        if (data[i + 3] < MIN_ALPHA) {
          data.fill(0, i, i + 4);
          continue;
        }
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) continue;
    const widthPx = x1 - x0 + 1;
    const heightPx = y1 - y0 + 1;
    const png = await sharp(data, { raw: { width: region.width, height: region.height, channels: 4 } })
      .extract({ left: x0, top: y0, width: widthPx, height: heightPx })
      .withMetadata({ density: PRINT_DPI }).png().toBuffer();
    const cm = (v: number) => Math.round(pxToCm(v) * 100) / 100;
    pieces.push({
      layerIds: group.map((g) => g.layer.id), png, widthPx, heightPx,
      xCm: cm(left + x0), yCm: cm(top + y0), widthCm: cm(widthPx), heightCm: cm(heightPx),
    });
  }
  // De arriba hacia abajo y de izquierda a derecha, para numerarlas como se leen
  return pieces.sort((a, b) => a.yCm - b.yCm || a.xCm - b.xCm);
}
