import { z } from "zod";

/** Zonas imprimibles de una prenda. */
export const ZONES = ["front", "back", "sleeveLeft", "sleeveRight"] as const;
export const zoneIdSchema = z.enum(ZONES);
export type ZoneId = z.infer<typeof zoneIdSchema>;

export const ZONE_LABELS: Record<ZoneId, string> = {
  front: "Frente",
  back: "Espalda",
  sleeveLeft: "Manga izquierda",
  sleeveRight: "Manga derecha",
};

/**
 * Rectángulo en unidades UV del modelo 3D (u a la derecha, v hacia abajo, vistos de frente a la zona).
 * En modelos exportados de CLO los UV son los mm del molde, así que el rectángulo mide lo mismo que el área real.
 */
export const uvRectSchema = z.object({
  u: z.number(),
  v: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});

/** Área imprimible real de una zona: tamaño en cm, mallas del modelo que la cubren y su rectángulo UV. */
export const zoneSpecSchema = z.object({
  widthCm: z.number().positive().max(60),
  heightCm: z.number().positive().max(60),
  meshes: z.array(z.string().min(1)).min(1),
  uv: uvRectSchema,
  /** Distancia del cuello al borde de arriba del área, para ubicar las estampas al plancharlas */
  collarOffsetCm: z.number().min(0).max(30).optional(),
});
export type ZoneSpec = z.infer<typeof zoneSpecSchema>;

export const productZonesSchema = z.partialRecord(zoneIdSchema, zoneSpecSchema);
export type ProductZones = z.infer<typeof productZonesSchema>;

export const productColorSchema = z.object({
  name: z.string().min(1).max(40),
  hex: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export type ProductColor = z.infer<typeof productColorSchema>;

/**
 * Una imagen pegada en una zona. Todo en cm, relativo a la esquina superior
 * izquierda del área imprimible; (x, y) es el centro de la imagen.
 */
export const designLayerSchema = z.object({
  id: z.string().min(1).max(40),
  imageId: z.string().min(1).max(200),
  zone: zoneIdSchema,
  x: z.number(),
  y: z.number(),
  widthCm: z.number().positive().max(60),
  heightCm: z.number().positive().max(60),
  rotation: z.number().min(-360).max(360).default(0),
});
export type DesignLayer = z.infer<typeof designLayerSchema>;

export const designSchema = z.object({
  productId: z.number().int().positive(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  layers: z.array(designLayerSchema).max(20),
});
export type Design = z.infer<typeof designSchema>;

export const printTierSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(40),
  maxSideCm: z.number().positive().max(60),
  price: z.number().int().nonnegative(),
});
export type PrintTier = z.infer<typeof printTierSchema>;
