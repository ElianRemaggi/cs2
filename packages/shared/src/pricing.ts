import type { DesignLayer, PrintTier, ProductZones, ZoneSpec } from "./design.ts";
import { visibleBox } from "./fit.ts";

/**
 * Rango de tamaño de una capa: el más chico cuyo lado máximo cubra el lado mayor de lo que se imprime.
 * Con la zona, cuenta solo la parte que cae dentro del área (lo que se pasa del borde se recorta).
 */
export function tierFor(layer: DesignLayer, tiers: readonly PrintTier[], spec?: Pick<ZoneSpec, "widthCm" | "heightCm">) {
  const printed = spec ? visibleBox(layer, spec) : { width: layer.widthCm, height: layer.heightCm };
  const side = Math.max(printed.width, printed.height);
  return [...tiers].sort((a, b) => a.maxSideCm - b.maxSideCm).find((tier) => side <= tier.maxSideCm + 1e-6);
}

export interface PriceLine {
  layerId: string;
  tier: string;
  price: number;
}

export interface PriceBreakdown {
  base: number;
  lines: PriceLine[];
  unit: number;
  quantity: number;
  total: number;
}

export class PricingError extends Error {}

export function priceItem(
  basePrice: number,
  layers: readonly DesignLayer[],
  tiers: readonly PrintTier[],
  quantity = 1,
  zones?: ProductZones,
): PriceBreakdown {
  const lines = layers.map((layer) => {
    const tier = tierFor(layer, tiers, zones?.[layer.zone]);
    if (!tier) throw new PricingError(`La imagen ${layer.id} supera el tamaño máximo de impresión`);
    return { layerId: layer.id, tier: tier.code, price: tier.price };
  });
  const unit = basePrice + lines.reduce((sum, line) => sum + line.price, 0);
  return { base: basePrice, lines, unit, quantity, total: unit * quantity };
}
