import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/seed.ts", "src/worker.ts"],
  format: ["esm"],
  platform: "node",
  target: "node24",
  clean: true,
  // El paquete compartido es TS fuente: se incluye en el bundle
  noExternal: ["@remeras/shared"],
});
