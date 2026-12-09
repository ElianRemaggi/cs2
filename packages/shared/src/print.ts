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
 * Factor de escalado con IA necesario (1, 2 o 4, lo que soporta Real-ESRGAN)
 * para llegar a PRINT_DPI. Más allá de ×4 se completa con un reescalado normal.
 */
export function upscaleFactor(sourcePx: number, printCm: number): 1 | 2 | 4 {
  const needed = cmToPx(printCm) / sourcePx;
  if (needed <= 1) return 1;
  return needed <= 2 ? 2 : 4;
}

export type PrintQuality = "ok" | "upscale" | "low";

/** Calidad esperada: ok sin tocar, "upscale" con IA basta, "low" incluso con ×4 queda pobre. */
export function printQuality(sourcePx: number, printCm: number): PrintQuality {
  const dpi = effectiveDpi(sourcePx, printCm);
  if (dpi >= MIN_SOURCE_DPI) return "ok";
  return dpi * 4 >= MIN_SOURCE_DPI ? "upscale" : "low";
}
