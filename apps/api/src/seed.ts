/**
 * Seed idempotente:
 * - crea el admin desde ADMIN_EMAIL / ADMIN_PASSWORD si no existe
 * - si no hay rangos de impresión, carga valores de ejemplo; crea/completa los productos de ejemplo
 */
import type { ProductColor, ProductZones } from "@remeras/shared";
import { env } from "./env";
import { prisma } from "./db";
import { hashPassword } from "./lib/auth";

async function seedAdmin() {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email || !env.ADMIN_PASSWORD) {
    console.log("ADMIN_EMAIL/ADMIN_PASSWORD no definidos: se omite el admin");
    return;
  }
  if (await prisma.adminUser.findUnique({ where: { email } })) return;
  await prisma.adminUser.create({ data: { email, passwordHash: await hashPassword(env.ADMIN_PASSWORD) } });
  console.log(`Admin ${email} creado`);
}

async function seedTiers() {
  if (await prisma.printTier.count()) return;
  // Precios de ejemplo en ARS: reemplazar por los reales
  await prisma.printTier.createMany({
    data: [
      { code: "A7", name: "Chico (hasta 10,5 cm)", maxSideCm: 10.5, price: 2000 },
      { code: "A6", name: "A6 (hasta 14,8 cm)", maxSideCm: 14.8, price: 3000 },
      { code: "A5", name: "A5 (hasta 21 cm)", maxSideCm: 21, price: 4500 },
      { code: "A4", name: "A4 (hasta 29,7 cm)", maxSideCm: 29.7, price: 6500 },
      { code: "A3", name: "A3 (hasta 42 cm)", maxSideCm: 42, price: 9500 },
    ],
  });
  console.log("Rangos de impresión de ejemplo creados");
}

const colors: ProductColor[] = [
  { name: "Blanco", hex: "#f4f4f1" },
  { name: "Negro", hex: "#1b1b1d" },
  { name: "Gris melange", hex: "#a3a3a6" },
  { name: "Gris topo", hex: "#5b5753" },
  { name: "Azul marino", hex: "#1d2840" },
  { name: "Azul francia", hex: "#2449a8" },
  { name: "Celeste", hex: "#8ec5e8" },
  { name: "Verde militar", hex: "#4d5a35" },
  { name: "Verde botella", hex: "#1f4d36" },
  { name: "Rojo", hex: "#b3202c" },
  { name: "Bordó", hex: "#5e1a26" },
  { name: "Amarillo", hex: "#f2c230" },
  { name: "Naranja", hex: "#e8682a" },
  { name: "Rosa", hex: "#f0a9c0" },
  { name: "Lila", hex: "#a891cf" },
  { name: "Arena", hex: "#d9c7a7" },
];

/**
 * Zonas del modelo genérico de remera (exportado de CLO: UV = mm del molde).
 * Mallas: "37" frente, "7" espalda, "36" manga izquierda, "39" manga derecha.
 * Cuello redondo: el escote del frente está en v≈-348 y el de la espalda en v≈-349.
 */
const FRONT_TOP = -320; // 2,8 cm bajo el cuello (centro del escote en v≈-348)
const BACK_TOP = -320; // 3 cm bajo el cuello de la espalda (v≈-350)
const tshirtZones = (frontW: number): ProductZones => ({
  // hasta 5 cm sobre el ruedo del frente (v≈291)
  front: { widthCm: frontW / 10, heightCm: 56, collarOffsetCm: 2.8, meshes: ["37"], uv: { u: -frontW / 2, v: FRONT_TOP, width: frontW, height: 560 } },
  // 60 cm: el máximo de zoneSpecSchema (el ruedo de la espalda está en v≈350)
  back: { widthCm: frontW / 10, heightCm: 60, collarOffsetCm: 3, meshes: ["7"], uv: { u: -frontW / 2, v: BACK_TOP, width: frontW, height: 600 } },
  sleeveLeft: { widthCm: 10, heightCm: 10, meshes: ["36"], uv: { u: -50, v: -70, width: 100, height: 100 } },
  sleeveRight: { widthCm: 10, heightCm: 10, meshes: ["39"], uv: { u: -50, v: -70, width: 100, height: 100 } },
});

const exampleProducts = [
  {
    slug: "remera-clasica", name: "Remera clásica", basePrice: 15000, sortOrder: 1, weightGrams: 200,
    sizes: ["S", "M", "L", "XL", "XXL"], zones: tshirtZones(300),
  },
  {
    slug: "remera-oversize", name: "Remera oversize", basePrice: 19000, sortOrder: 2, weightGrams: 260,
    sizes: ["S", "M", "L", "XL"], zones: tshirtZones(340),
  },
];

/** Modelo genérico (cuello redondo). El nombre cambia con cada versión porque los estáticos se cachean un año. */
const MODEL_URL = "/models/tshirt-cuello-redondo.glb";
/** Versiones anteriores del modelo genérico, que se reemplazan por la actual. */
const LEGACY_MODEL_URLS = ["/models/tshirt.glb"];

/**
 * Áreas de frente y espalda anteriores (más chicas). Los productos que todavía las tienen pasan a las
 * actuales, y sus diseños guardados se corren en y para que las imágenes no se muevan sobre la prenda
 * (la posición de cada capa se mide desde el borde de arriba del área).
 */
const LEGACY_TOPS = { front: -213, back: -280 } as const;

async function migrateZones() {
  for (const product of exampleProducts) {
    const row = await prisma.product.findUnique({ where: { slug: product.slug } });
    if (!row) continue;
    const zones = row.zones as ProductZones;
    if (zones.front?.uv.v !== LEGACY_TOPS.front) continue;
    const shift = {
      front: (LEGACY_TOPS.front - (product.zones.front?.uv.v ?? LEGACY_TOPS.front)) / 10,
      back: zones.back?.uv.v === LEGACY_TOPS.back ? (LEGACY_TOPS.back - (product.zones.back?.uv.v ?? LEGACY_TOPS.back)) / 10 : 0,
    };
    const designs = await prisma.design.findMany({ where: { productId: row.id } });
    await prisma.$transaction([
      prisma.product.update({ where: { id: row.id }, data: { zones: product.zones } }),
      ...designs.map((design) => {
        const data = design.data as { layers?: { zone: string; y: number }[] };
        const layers = (data.layers ?? []).map((layer) =>
          layer.zone === "front" || layer.zone === "back"
            ? { ...layer, y: Math.round((layer.y + shift[layer.zone]) * 10) / 10 }
            : layer);
        return prisma.design.update({ where: { id: design.id }, data: { data: { ...data, layers } } });
      }),
    ]);
    console.log(`Producto ${product.slug}: áreas de frente y espalda agrandadas (${designs.length} diseños ajustados)`);
  }
}

/** Completa la distancia al cuello en los productos que tienen las áreas actuales pero se crearon sin ese dato. */
async function addCollarOffsets() {
  for (const product of exampleProducts) {
    const row = await prisma.product.findUnique({ where: { slug: product.slug } });
    if (!row) continue;
    const zones = structuredClone(row.zones) as ProductZones;
    let changed = false;
    for (const zone of ["front", "back"] as const) {
      const current = zones[zone];
      const known = product.zones[zone];
      if (!current || !known || current.collarOffsetCm !== undefined || current.uv.v !== known.uv.v) continue;
      current.collarOffsetCm = known.collarOffsetCm;
      changed = true;
    }
    if (changed) await prisma.product.update({ where: { id: row.id }, data: { zones } });
  }
}

/** Crea los productos de ejemplo; si existen pero todavía no tienen modelo 3D, les asigna el genérico. */
async function seedProducts() {
  await migrateZones();
  await addCollarOffsets();
  const legacy = await prisma.product.updateMany({ where: { modelUrl: { in: LEGACY_MODEL_URLS } }, data: { modelUrl: MODEL_URL } });
  if (legacy.count) console.log(`${legacy.count} productos pasados al modelo ${MODEL_URL}`);
  for (const product of exampleProducts) {
    const data = { ...product, colors, modelUrl: MODEL_URL };
    const existing = await prisma.product.findUnique({ where: { slug: product.slug } });
    if (!existing) {
      await prisma.product.create({ data });
      console.log(`Producto ${product.slug} creado`);
    } else if (!existing.modelUrl) {
      await prisma.product.update({ where: { id: existing.id }, data: { modelUrl: data.modelUrl, zones: data.zones, colors } });
      console.log(`Producto ${product.slug}: modelo 3D genérico asignado`);
    }
  }
}

await seedAdmin();
await seedTiers();
await seedProducts();
await prisma.$disconnect();
