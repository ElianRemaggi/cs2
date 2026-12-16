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
  /** Carpeta con los modelos de reescalado (.onnx) */
  MODELS_DIR: z.string().default("models"),
  /** Núcleos que usa el reescalado; 0 = todos */
  UPSCALE_THREADS: z.coerce.number().int().min(0).default(0),
  /** Reconstruye el índice de imágenes al arrancar */
  INDEX_ON_START: z.stringbool().default(true),
  /** URL pública de la tienda (para volver de Mercado Pago y recibir sus notificaciones) */
  PUBLIC_URL: z.url().default("http://localhost:5175"),
  /** Access token de Mercado Pago; sin él los pedidos quedan pendientes y se cobran por fuera */
  MP_ACCESS_TOKEN: z.string().optional(),
  /** Clave secreta de las notificaciones (webhooks) de Mercado Pago, para verificar la firma */
  MP_WEBHOOK_SECRET: z.string().optional(),
  /** Emails al cliente con Resend; sin la clave o el remitente no se manda nada */
  RESEND_API_KEY: z.string().optional(),
  /** Remitente: "Nombre <casilla@dominio>", con el dominio verificado en Resend */
  EMAIL_FROM: z.string().optional(),
  /** Casilla que recibe las respuestas; si falta, el email aclara que no se puede responder */
  EMAIL_REPLY_TO: z.string().optional(),
  RESEND_API_URL: z.url().default("https://api.resend.com"),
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
