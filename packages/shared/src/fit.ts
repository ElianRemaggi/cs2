import type { DesignLayer, ZoneSpec } from "./design.ts";

/** Caja que ocupa una capa rotada (cm). */
export function rotatedBox(layer: Pick<DesignLayer, "widthCm" | "heightCm" | "rotation">) {
  const rad = (layer.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return { width: layer.widthCm * cos + layer.heightCm * sin, height: layer.widthCm * sin + layer.heightCm * cos };
}

/** ¿La capa (rotada) entra completa en el área imprimible? Tolera el redondeo a 1 mm. */
export function layerFits(layer: DesignLayer, spec: ZoneSpec, tolerance = 0.15) {
  const box = rotatedBox(layer);
  return (
    layer.x - box.width / 2 >= -tolerance &&
    layer.x + box.width / 2 <= spec.widthCm + tolerance &&
    layer.y - box.height / 2 >= -tolerance &&
    layer.y + box.height / 2 <= spec.heightCm + tolerance
  );
}
