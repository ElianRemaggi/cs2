import type { DesignLayer, ZoneSpec } from "./design.ts";

/**
 * Cuánto puede superar una imagen al área imprimible (por lado). Muchas imágenes traen márgenes
 * transparentes: agrandarlas más allá del área y recortar lo que sobra permite aprovecharla entera.
 */
export const OVERFLOW_FACTOR = 2;

/** Caja que ocupa una capa rotada (cm). */
export function rotatedBox(layer: Pick<DesignLayer, "widthCm" | "heightCm" | "rotation">) {
  const rad = (layer.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return { width: layer.widthCm * cos + layer.heightCm * sin, height: layer.widthCm * sin + layer.heightCm * cos };
}

/** Parte de la caja de la capa que cae dentro del área imprimible (cm): es lo que se imprime. */
export function visibleBox(layer: DesignLayer, spec: Pick<ZoneSpec, "widthCm" | "heightCm">) {
  const box = rotatedBox(layer);
  const width = Math.min(spec.widthCm, layer.x + box.width / 2) - Math.max(0, layer.x - box.width / 2);
  const height = Math.min(spec.heightCm, layer.y + box.height / 2) - Math.max(0, layer.y - box.height / 2);
  return { width: Math.max(0, width), height: Math.max(0, height) };
}

/**
 * ¿La capa se puede imprimir en la zona? Puede pasarse del borde (lo que sobra se recorta),
 * pero su centro tiene que quedar dentro del área y no puede medir más de OVERFLOW_FACTOR veces la zona.
 */
export function layerFits(layer: DesignLayer, spec: ZoneSpec, tolerance = 0.15) {
  const box = rotatedBox(layer);
  return (
    layer.x >= -tolerance &&
    layer.x <= spec.widthCm + tolerance &&
    layer.y >= -tolerance &&
    layer.y <= spec.heightCm + tolerance &&
    box.width <= spec.widthCm * OVERFLOW_FACTOR + tolerance &&
    box.height <= spec.heightCm * OVERFLOW_FACTOR + tolerance
  );
}
