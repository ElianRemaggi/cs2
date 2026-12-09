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
 * Zonas del modelo genérico /models/tshirt.glb (exportado de CLO: UV = mm del molde).
 * Mallas: "37" frente, "7" espalda, "36" manga izquierda, "39" manga derecha.
 * El escote del frente está en v≈-293 y el de la espalda en v≈-349.
 */
const tshirtZones = (frontW: number, frontH: number): ProductZones => ({
  front: { widthCm: frontW / 10, heightCm: frontH / 10, meshes: ["37"], uv: { u: -frontW / 2, v: -213, width: frontW, height: frontH } },
  back: { widthCm: frontW / 10, heightCm: 42, meshes: ["7"], uv: { u: -frontW / 2, v: -280, width: frontW, height: 420 } },
  sleeveLeft: { widthCm: 10, heightCm: 10, meshes: ["36"], uv: { u: -50, v: -70, width: 100, height: 100 } },
  sleeveRight: { widthCm: 10, heightCm: 10, meshes: ["39"], uv: { u: -50, v: -70, width: 100, height: 100 } },
});

const exampleProducts = [
  {
    slug: "remera-clasica", name: "Remera clásica", basePrice: 15000, sortOrder: 1, weightGrams: 200,
    sizes: ["S", "M", "L", "XL", "XXL"], zones: tshirtZones(300, 400),
  },
  {
    slug: "remera-oversize", name: "Remera oversize", basePrice: 19000, sortOrder: 2, weightGrams: 260,
    sizes: ["S", "M", "L", "XL"], zones: tshirtZones(340, 420),
  },
];

/** Crea los productos de ejemplo; si existen pero todavía no tienen modelo 3D, les asigna el genérico. */
async function seedProducts() {
  for (const product of exampleProducts) {
    const data = { ...product, colors, modelUrl: "/models/tshirt.glb" };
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
