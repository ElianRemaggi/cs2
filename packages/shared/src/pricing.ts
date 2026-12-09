import type { DesignLayer, PrintTier } from "./design.ts";

/** Rango de tamaño de una capa: el más chico cuyo lado máximo cubra el lado mayor de la imagen. */
export function tierFor(layer: Pick<DesignLayer, "widthCm" | "heightCm">, tiers: readonly PrintTier[]) {
  const side = Math.max(layer.widthCm, layer.heightCm);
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
): PriceBreakdown {
  const lines = layers.map((layer) => {
    const tier = tierFor(layer, tiers);
    if (!tier) throw new PricingError(`La imagen ${layer.id} supera el tamaño máximo de impresión`);
    return { layerId: layer.id, tier: tier.code, price: tier.price };
  });
  const unit = basePrice + lines.reduce((sum, line) => sum + line.price, 0);
  return { base: basePrice, lines, unit, quantity, total: unit * quantity };
}
