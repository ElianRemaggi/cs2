/**
 * Worker de impresión: toma las tandas pendientes de la base, de a una.
 * Tiene que haber un solo worker: al arrancar retoma las que quedaron a medias.
 */
import { writeFile } from "node:fs/promises";
import { prisma } from "./db";
import { processBatch } from "./services/print-batch";

const POLL_MS = 3000;
/** Lo mira el healthcheck de compose: si deja de actualizarse, el worker está trabado. */
const beat = () => void writeFile("/tmp/worker-alive", String(Date.now())).catch(() => {});

async function next() {
  const batch = await prisma.printBatch.findFirst({ where: { status: "PENDING" }, orderBy: { id: "asc" }, select: { id: true } });
  if (!batch) return false;
  const { count } = await prisma.printBatch.updateMany({ where: { id: batch.id, status: "PENDING" }, data: { status: "PROCESSING", progress: 0, error: null } });
  if (!count) return true;
  const start = Date.now();
  console.log(`Tanda #${batch.id}: empieza`);
  try {
    await processBatch(batch.id);
    console.log(`Tanda #${batch.id}: lista en ${Math.round((Date.now() - start) / 1000)} s`);
  } catch (err) {
    console.error(`Tanda #${batch.id}:`, err);
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await prisma.printBatch.updateMany({ where: { id: batch.id }, data: { status: "FAILED", step: null, error, finishedAt: new Date() } });
  }
  return true;
}

for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => process.exit(0));

beat();
setInterval(beat, 15_000);
console.log("Worker de impresión esperando tandas");
let resumed = false;
for (;;) {
  try {
    if (!resumed) {
      const { count } = await prisma.printBatch.updateMany({ where: { status: "PROCESSING" }, data: { status: "PENDING" } });
      if (count) console.log(`${count} tanda(s) a medias: se retoman`);
      resumed = true;
    }
    if (await next()) continue;
  } catch (err) {
    console.error("Worker:", err); // p. ej. la base reiniciándose
  }
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
