import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET debe tener al menos 32 caracteres"),
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  /** Carpeta que contiene los clones CSGO-API y counter-strike-image-tracker */
  DATA_DIR: z.string().default("../../.."),
  /** Archivos generados (caché de imágenes, archivos de impresión, mockups) */
  STORAGE_DIR: z.string().default("../../storage"),
  /** Reconstruye el índice de imágenes al arrancar */
  INDEX_ON_START: z.stringbool().default(true),
  /** Carpeta del frontend compilado; si está definida la API también sirve la web */
  WEB_DIST: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Variables de entorno inválidas:", z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
