import { env } from "./env";
import { createApp } from "./app";
import { prisma } from "./db";
import { startEmailLoop } from "./services/emails";
import { buildImageIndex } from "./services/image-index";

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`API escuchando en :${env.PORT} (${env.NODE_ENV})`);
  startEmailLoop();
  if (env.INDEX_ON_START) buildImageIndex().catch((err) => console.error("Índice de imágenes falló:", err));
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
