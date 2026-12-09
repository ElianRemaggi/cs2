import { defineConfig, env } from "prisma/config";

// Prisma 7 no carga .env sola: en desarrollo los scripts usan `node --env-file`,
// en Docker las variables vienen del entorno del contenedor.
try {
  process.loadEnvFile(".env");
} catch {
  // sin .env: se usan las variables del entorno
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
