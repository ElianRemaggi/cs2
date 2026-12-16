/**
 * Reescalado con IA (Real-ESRGAN, en CPU) para imprimir las imágenes chicas de la galería.
 * El modelo agranda ×4; para ×16 se pasa dos veces. Cada resultado queda en caché en disco.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { InferenceSession } from "onnxruntime-node";
import sharp from "sharp";
import { env } from "../env";

/** Para ilustraciones (stickers, grafitis, skins): bordes limpios y rápido. */
const DRAWING = "realesrgan-x4plus-anime-6b";
/** Conserva texturas como el bordado de los parches, donde el otro inventa grietas; tarda el triple. */
const TEXTURE = "realesrgan-x4plus";
const TEXTURED_CATEGORIES = new Set(["patches", "collectibles"]);
const SCALE = 4;
/** Se procesa por bloques para acotar la memoria; el margen evita que se noten las uniones. */
const TILE = 256;
const PAD = 16;

const cacheDir = () => path.resolve(env.STORAGE_DIR, "cache/upscaled");

/** Se carga recién al usarla: la tienda importa este módulo pero solo el worker agranda imágenes. */
function loadOrt() {
  process.env.ORT_DISABLE_TELEMETRY = "1"; // tiene que estar antes de cargar la librería
  return import("onnxruntime-node");
}

const sessions = new Map<string, Promise<InferenceSession>>();
async function getSession(model: string) {
  const ort = await loadOrt();
  let session = sessions.get(model);
  if (!session) {
    session = ort.InferenceSession.create(path.resolve(env.MODELS_DIR, `${model}.onnx`), {
      executionProviders: ["cpu"],
      intraOpNumThreads: env.UPSCALE_THREADS,
      // Sin esto onnxruntime retiene la memoria del bloque más grande entre imágenes
      enableCpuMemArena: false,
    });
    sessions.set(model, session);
  }
  return session;
}

type Raw = { data: Uint8Array; width: number; height: number; channels: number };

/** Pasa una imagen RGB por el modelo, bloque por bloque. */
async function runRgb(modelName: string, { data, width, height }: Raw): Promise<Raw> {
  const ort = await loadOrt();
  const model = await getSession(modelName);
  const W = width * SCALE;
  const H = height * SCALE;
  const out = new Uint8Array(W * H * 3);
  for (let ty = 0; ty < height; ty += TILE) {
    for (let tx = 0; tx < width; tx += TILE) {
      const tw = Math.min(TILE, width - tx);
      const th = Math.min(TILE, height - ty);
      const w = tw + 2 * PAD;
      const h = th + 2 * PAD;
      const input = new Float32Array(3 * w * h);
      for (let y = 0; y < h; y++) {
        const sy = Math.min(height - 1, Math.max(0, ty + y - PAD));
        for (let x = 0; x < w; x++) {
          const sx = Math.min(width - 1, Math.max(0, tx + x - PAD));
          const s = (sy * width + sx) * 3;
          for (let c = 0; c < 3; c++) input[c * w * h + y * w + x] = data[s + c] / 255;
        }
      }
      const tensor = new ort.Tensor("float32", input, [1, 3, h, w]);
      const result = (await model.run({ input: tensor })).output.data as Float32Array;
      const ow = w * SCALE;
      const plane = ow * h * SCALE;
      for (let y = 0; y < th * SCALE; y++) {
        for (let x = 0; x < tw * SCALE; x++) {
          const s = (y + PAD * SCALE) * ow + x + PAD * SCALE;
          const d = ((ty * SCALE + y) * W + tx * SCALE + x) * 3;
          for (let c = 0; c < 3; c++) out[d + c] = Math.round(Math.min(1, Math.max(0, result[c * plane + s])) * 255);
        }
      }
    }
  }
  return { data: out, width: W, height: H, channels: 3 };
}

/**
 * Extiende el color de los bordes hacia lo transparente: ahí el PNG suele traer negro, y al agrandar
 * ese negro se mezclaría con el borde y quedaría un halo oscuro alrededor de la estampa.
 */
export function bleedColor(rgba: Uint8Array, width: number, height: number, steps = 24) {
  const n = width * height;
  const rgb = new Uint8Array(n * 3);
  const known = new Uint8Array(n);
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] < 32) continue;
    known[i] = 1;
    count++;
    for (let c = 0; c < 3; c++) sum[c] += rgb[i * 3 + c] = rgba[i * 4 + c];
  }
  let frontier: number[] = [];
  for (let step = 0; step < steps; step++) {
    frontier = [];
    for (let i = 0; i < n; i++) {
      if (known[i]) continue;
      const x = i % width;
      const y = (i - x) / width;
      const acc = [0, 0, 0];
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (!known[j]) continue;
          k++;
          for (let c = 0; c < 3; c++) acc[c] += rgb[j * 3 + c];
        }
      }
      if (!k) continue;
      for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(acc[c] / k);
      frontier.push(i);
    }
    if (!frontier.length) break;
    for (const i of frontier) known[i] = 1;
  }
  if (count) for (let i = 0; i < n; i++) if (!known[i]) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(sum[c] / count);
  return rgb;
}

/** Una pasada ×4 de una imagen RGBA: el color y la transparencia se agrandan por separado. */
async function pass(model: string, { data, width, height }: Raw, sharpenAlpha: boolean): Promise<Raw> {
  const n = width * height;
  const color = await runRgb(model, { data: bleedColor(data, width, height), width, height, channels: 3 });
  const mask = new Uint8Array(n);
  let opaque = true;
  for (let i = 0; i < n; i++) if ((mask[i] = data[i * 4 + 3]) < 255) opaque = false;

  const m = color.width * color.height;
  let alpha: Uint8Array | null = null;
  if (!opaque && sharpenAlpha) {
    const gray = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) gray[i * 3] = gray[i * 3 + 1] = gray[i * 3 + 2] = mask[i];
    const big = (await runRgb(model, { data: gray, width, height, channels: 3 })).data;
    alpha = new Uint8Array(m);
    for (let i = 0; i < m; i++) alpha[i] = Math.round((big[i * 3] + big[i * 3 + 1] + big[i * 3 + 2]) / 3);
  } else if (!opaque) {
    // En la segunda pasada el borde ya está definido: alcanza con un agrandado común
    alpha = await sharp(mask, { raw: { width, height, channels: 1 } })
      .resize(color.width, color.height, { kernel: "cubic", fit: "fill" }).extractChannel(0).raw().toBuffer();
  }
  const out = new Uint8Array(m * 4);
  for (let i = 0; i < m; i++) {
    out[i * 4] = color.data[i * 3];
    out[i * 4 + 1] = color.data[i * 3 + 1];
    out[i * 4 + 2] = color.data[i * 3 + 2];
    // El modelo no devuelve 0 y 255 exactos: sin esto quedaría un velo casi invisible que igual se imprime
    const a = alpha ? alpha[i] : 255;
    out[i * 4 + 3] = a < 10 ? 0 : a > 245 ? 255 : a;
  }
  return { data: out, width: color.width, height: color.height, channels: 4 };
}

/** Devuelve la imagen agrandada ×4 o ×16 en PNG (o la misma si el factor es 1). */
export async function upscale(png: Buffer, factor: 1 | 4 | 16, category = ""): Promise<Buffer> {
  if (factor === 1) return png;
  const model = TEXTURED_CATEGORIES.has(category) ? TEXTURE : DRAWING;
  const key = createHash("sha1").update(png).digest("hex");
  const file = path.join(cacheDir(), `${key}-${model}-x${factor}.png`);
  try {
    return await readFile(file);
  } catch {
    // no está en caché
  }
  // ×16 parte del resultado ×4 (que también queda guardado), ya limpio: ahí siempre alcanza el modelo rápido
  const source = factor === 16 ? await upscale(png, 4, category) : png;
  const { data, info } = await sharp(source).toColourspace("srgb").ensureAlpha().raw({ depth: "uchar" }).toBuffer({ resolveWithObject: true });
  const out = await pass(factor === 16 ? DRAWING : model, { data, width: info.width, height: info.height, channels: 4 }, factor === 4);
  const result = await sharp(out.data, { raw: { width: out.width, height: out.height, channels: 4 } }).png({ compressionLevel: 4 }).toBuffer();
  await mkdir(cacheDir(), { recursive: true });
  await writeFile(`${file}.tmp`, result);
  await rename(`${file}.tmp`, file);
  return result;
}
