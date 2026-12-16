/** Plancha DTF: acomoda las piezas, agrega las etiquetas y escribe el PNG a 300 dpi con su vista previa. */
import { stat } from "node:fs/promises";
import sharp from "sharp";
import { cmToPx, nest, PRINT_DPI, pxToCm, type NestPlacement, type PrintSettings } from "@remeras/shared";
import { writePng } from "../lib/png-writer";

export type SheetPiece = { path: string; widthPx: number; heightPx: number; copies: number; label: string };
export type SheetInfo = { file: string; preview: string; widthPx: number; heightPx: number; widthCm: number; lengthCm: number; bytes: number; pieces: number };

const FONT_PX = cmToPx(0.3);
const LABEL_HEIGHT = cmToPx(0.45);
const LABEL_GAP = cmToPx(0.15);
const STRIP_ROWS = 256;
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

const labelWidth = (text: string) => Math.ceil(text.length * FONT_PX * 0.68);
const escapeXml = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** La pieza con su etiqueta debajo, girada como va en la plancha (RGBA sin comprimir). */
async function boxPixels(piece: SheetPiece, boxW: number, boxH: number, labels: boolean, rotated: boolean) {
  let image = sharp(piece.path).ensureAlpha();
  if (labels) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${labelWidth(piece.label)}" height="${LABEL_HEIGHT}">
      <text x="0" y="${Math.round(LABEL_HEIGHT * 0.75)}" font-family="DejaVu Sans, sans-serif" font-size="${FONT_PX}" fill="#000">${escapeXml(piece.label)}</text></svg>`;
    const composed = await sharp({ create: { width: boxW, height: boxH, channels: 4, background: CLEAR } })
      .composite([{ input: piece.path, left: 0, top: 0 }, { input: Buffer.from(svg), left: 0, top: piece.heightPx + LABEL_GAP }])
      .raw().toBuffer();
    image = sharp(composed, { raw: { width: boxW, height: boxH, channels: 4 } });
  }
  if (rotated) image = image.rotate(90);
  return image.raw().toBuffer();
}

export async function buildSheets(
  pieces: readonly SheetPiece[], settings: PrintSettings, dir: string,
  onProgress: (done: number, total: number) => Promise<void>,
): Promise<SheetInfo[]> {
  const width = cmToPx(settings.sheetWidthCm);
  const boxes = pieces.map((p) => settings.labels
    ? { width: Math.max(p.widthPx, labelWidth(p.label)), height: p.heightPx + LABEL_GAP + LABEL_HEIGHT }
    : { width: p.widthPx, height: p.heightPx });
  const items = pieces.flatMap((p, i) => Array.from({ length: p.copies }, (_, copy) => ({ id: `${i}:${copy}`, ...boxes[i] })));
  const sheets = nest(items, { width, maxLength: cmToPx(settings.maxLengthCm), gap: cmToPx(settings.gapCm) });
  const totalRows = sheets.reduce((sum, s) => sum + s.length, 0);
  let doneRows = 0;

  const result: SheetInfo[] = [];
  for (const [index, sheet] of sheets.entries()) {
    const pieceOf = (p: NestPlacement) => Number(p.id.split(":")[0]);
    const file = `plancha-${index + 1}.png`;
    const preview = `plancha-${index + 1}.webp`;

    async function* rows() {
      const open = new Map<string, Buffer>();
      for (let top = 0; top < sheet.length; top += STRIP_ROWS) {
        const lines = Math.min(STRIP_ROWS, sheet.length - top);
        const strip = Buffer.alloc(lines * width * 4);
        const active = sheet.placements.filter((p) => p.y < top + lines && p.y + p.height > top);
        const key = (p: NestPlacement) => `${pieceOf(p)}:${p.rotated}`;
        const needed = new Set(active.map(key));
        for (const k of open.keys()) if (!needed.has(k)) open.delete(k);
        for (const p of active) {
          let pixels = open.get(key(p));
          if (!pixels) {
            const i = pieceOf(p);
            pixels = await boxPixels(pieces[i], boxes[i].width, boxes[i].height, settings.labels, p.rotated);
            open.set(key(p), pixels);
          }
          const from = Math.max(top, p.y);
          const to = Math.min(top + lines, p.y + p.height);
          for (let y = from; y < to; y++) {
            const start = (y - p.y) * p.width * 4;
            pixels.copy(strip, ((y - top) * width + p.x) * 4, start, start + p.width * 4);
          }
        }
        yield strip;
        doneRows += lines;
        await onProgress(doneRows, totalRows);
      }
    }
    await writePng(`${dir}/${file}`, width, sheet.length, PRINT_DPI, rows());

    // WebP admite hasta 16383 px de lado
    const scale = Math.min(1000 / width, 12_000 / sheet.length);
    const small = [];
    for (const p of sheet.placements) {
      const i = pieceOf(p);
      let image = sharp(pieces[i].path);
      if (p.rotated) image = image.rotate(90);
      const w = p.rotated ? pieces[i].heightPx : pieces[i].widthPx;
      const h = p.rotated ? pieces[i].widthPx : pieces[i].heightPx;
      // Girada en sentido horario, la etiqueta queda a la izquierda de la pieza
      const x = p.rotated ? p.x + p.width - w : p.x;
      const input = await image.resize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), { fit: "fill" }).png().toBuffer();
      small.push({ input, left: Math.floor(x * scale), top: Math.floor(p.y * scale) });
    }
    await sharp({ create: { width: Math.ceil(width * scale) + 1, height: Math.ceil(sheet.length * scale) + 1, channels: 4, background: CLEAR } })
      .composite(small).webp({ quality: 80 }).toFile(`${dir}/${preview}`);

    result.push({
      file, preview, widthPx: width, heightPx: sheet.length, widthCm: settings.sheetWidthCm,
      lengthCm: Math.round(pxToCm(sheet.length) * 10) / 10, bytes: (await stat(`${dir}/${file}`)).size, pieces: sheet.placements.length,
    });
  }
  return result;
}
