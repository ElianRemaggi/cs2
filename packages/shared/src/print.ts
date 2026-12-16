import { z } from "zod";

export const CM_PER_INCH = 2.54;
/** Resolución objetivo de los archivos de impresión. */
export const PRINT_DPI = 300;
/** Por debajo de esta resolución efectiva la imagen necesita escalado con IA. */
export const MIN_SOURCE_DPI = 150;

export const cmToPx = (cm: number, dpi = PRINT_DPI) => Math.round((cm / CM_PER_INCH) * dpi);
export const pxToCm = (px: number, dpi = PRINT_DPI) => (px / dpi) * CM_PER_INCH;

/** Resolución efectiva (dpi) de una imagen de `px` píxeles impresa a `cm` centímetros. */
export const effectiveDpi = (px: number, cm: number) => (px / cm) * CM_PER_INCH;

/**
 * Cuánto agrandar la imagen con IA antes de ajustarla al tamaño exacto (el modelo agranda ×4 por pasada):
 * nada si ya llega a PRINT_DPI, ×4 si con eso alcanza MIN_SOURCE_DPI y ×16 si no.
 */
export function upscaleFactor(sourcePx: number, printCm: number): 1 | 4 | 16 {
  const dpi = effectiveDpi(sourcePx, printCm);
  if (dpi >= PRINT_DPI) return 1;
  return dpi * 4 >= MIN_SOURCE_DPI ? 4 : 16;
}

export type PrintQuality = "ok" | "upscale" | "low";

/** Calidad esperada: ok sin tocar, "upscale" con IA basta, "low" incluso con ×4 queda pobre. */
export function printQuality(sourcePx: number, printCm: number): PrintQuality {
  const dpi = effectiveDpi(sourcePx, printCm);
  if (dpi >= MIN_SOURCE_DPI) return "ok";
  return dpi * 4 >= MIN_SOURCE_DPI ? "upscale" : "low";
}

/** Configuración de la plancha DTF (setting "print"). */
export const printSettingsSchema = z.object({
  /** Ancho imprimible del film */
  sheetWidthCm: z.number().min(20).max(160),
  /** Largo máximo por plancha; se usa solo lo necesario */
  maxLengthCm: z.number().min(30).max(500),
  /** Separación entre estampas, para poder cortarlas */
  gapCm: z.number().min(0).max(5),
  /** Texto chico debajo de cada estampa (pedido, talle, zona) */
  labels: z.boolean(),
});
export type PrintSettings = z.infer<typeof printSettingsSchema>;
export const DEFAULT_PRINT_SETTINGS: PrintSettings = { sheetWidthCm: 58, maxLengthCm: 500, gapCm: 1, labels: true };

export const BATCH_STATUSES = ["PENDING", "PROCESSING", "READY", "FAILED"] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];
export const BATCH_STATUS_LABELS: Record<BatchStatus, string> = {
  PENDING: "En cola",
  PROCESSING: "Procesando",
  READY: "Lista",
  FAILED: "Con error",
};
