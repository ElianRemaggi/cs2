import { useEffect, useState } from "react";
import { designLayerSchema, rotatedBox, type DesignLayer, type PrintTier, type ZoneId, type ZoneSpec } from "@remeras/shared";
import { z } from "zod";

export const MIN_SIDE_CM = 2;

const draftSchema = z.object({ color: z.string().optional(), layers: z.array(designLayerSchema).max(20) });
type Draft = z.infer<typeof draftSchema>;

const storageKey = (productId: number) => `remeras:diseño:${productId}`;

function readDraft(productId: number): Draft {
  try {
    const parsed = draftSchema.safeParse(JSON.parse(localStorage.getItem(storageKey(productId)) ?? "null"));
    if (parsed.success) return parsed.data;
  } catch {
    // borrador ilegible: se empieza de cero
  }
  return { layers: [] };
}

/** Reemplaza el borrador del producto (p. ej. para personalizar una remera del catálogo). */
export function writeDraft(productId: number, draft: Draft) {
  localStorage.setItem(storageKey(productId), JSON.stringify(draft));
}

/** Borrador del diseño por producto, guardado en el navegador. */
export function useDraft(productId: number) {
  const [draft, setDraft] = useState<Draft & { productId: number }>(() => ({ productId, ...readDraft(productId) }));
  const current = draft.productId === productId ? draft : { productId, ...readDraft(productId) };
  if (current !== draft) setDraft(current);

  useEffect(() => {
    localStorage.setItem(storageKey(current.productId), JSON.stringify({ color: current.color, layers: current.layers }));
  }, [current]);

  return {
    color: current.color,
    layers: current.layers,
    setColor: (color: string) => setDraft({ ...current, color }),
    setLayers: (update: (layers: DesignLayer[]) => DesignLayer[]) =>
      setDraft((prev) => ({ ...prev, layers: update(prev.productId === productId ? prev.layers : current.layers) })),
  };
}

/** Lado máximo permitido: el del rango más grande, sin pasarse del área de la zona. */
export function maxSize(spec: ZoneSpec, tiers: readonly PrintTier[], aspect: number) {
  const tierMax = Math.max(...tiers.map((t) => t.maxSideCm), MIN_SIDE_CM);
  const maxW = Math.min(spec.widthCm, tierMax, Math.min(spec.heightCm, tierMax) * aspect);
  return { maxW, maxH: maxW / aspect };
}

/** Ajusta tamaño (manteniendo proporción) y posición para que la capa quede dentro de la zona. */
export function fitLayer(layer: DesignLayer, spec: ZoneSpec, tiers: readonly PrintTier[]): DesignLayer {
  const aspect = layer.widthCm / layer.heightCm;
  const { maxW } = maxSize(spec, tiers, aspect);
  const minW = aspect >= 1 ? MIN_SIDE_CM * aspect : MIN_SIDE_CM;
  const widthCm = round(Math.min(maxW, Math.max(minW, layer.widthCm)));
  const heightCm = round(widthCm / aspect);
  const rotation = Math.round((((layer.rotation % 360) + 540) % 360) - 180);
  // Caja que ocupa la imagen rotada: tiene que quedar entera dentro del área imprimible
  const { width: boxW, height: boxH } = rotatedBox({ widthCm, heightCm, rotation });
  const clamp = (value: number, box: number, total: number) =>
    box >= total ? total / 2 : Math.min(total - box / 2, Math.max(box / 2, value));
  return {
    ...layer,
    widthCm,
    heightCm,
    rotation,
    x: round(clamp(layer.x, boxW, spec.widthCm)),
    y: round(clamp(layer.y, boxH, spec.heightCm)),
  };
}

export function newLayer(imageId: string, zone: ZoneId, spec: ZoneSpec, img: HTMLImageElement, tiers: readonly PrintTier[]): DesignLayer {
  const aspect = img.naturalWidth / img.naturalHeight || 1;
  const width = Math.min(spec.widthCm * 0.5, 12);
  const isBody = zone === "front" || zone === "back";
  return fitLayer(
    {
      id: crypto.randomUUID().slice(0, 8),
      imageId,
      zone,
      x: spec.widthCm / 2,
      y: isBody ? spec.heightCm * 0.3 : spec.heightCm / 2,
      widthCm: width,
      heightCm: width / aspect,
      rotation: 0,
    },
    spec,
    tiers,
  );
}

const round = (n: number) => Math.round(n * 10) / 10;
