import { test } from "node:test";
import assert from "node:assert/strict";
import { cmToPx, priceItem, printQuality, pxToCm, tierFor, upscaleFactor, type DesignLayer, type PrintTier } from "./index.ts";

const tiers: PrintTier[] = [
  { code: "A3", name: "A3", maxSideCm: 42, price: 9000 },
  { code: "A6", name: "A6", maxSideCm: 14.8, price: 2500 },
  { code: "A5", name: "A5", maxSideCm: 21, price: 4000 },
  { code: "A4", name: "A4", maxSideCm: 29.7, price: 6000 },
];
const layer = (id: string, widthCm: number, heightCm: number): DesignLayer =>
  ({ id, imageId: "x", zone: "front", x: 0, y: 0, widthCm, heightCm, rotation: 0 });

test("cm y px a 300 dpi", () => {
  assert.equal(cmToPx(2.54), 300);
  assert.equal(cmToPx(29.7), 3508);
  assert.ok(Math.abs(pxToCm(300) - 2.54) < 1e-9);
});

test("rango por lado mayor, incluido el borde exacto", () => {
  assert.equal(tierFor(layer("a", 10, 14.8), tiers)?.code, "A6");
  assert.equal(tierFor(layer("a", 14.9, 3), tiers)?.code, "A5");
  assert.equal(tierFor(layer("a", 30, 20), tiers)?.code, "A3");
  assert.equal(tierFor(layer("a", 43, 1), tiers), undefined);
});

test("precio: base + rangos × cantidad", () => {
  const price = priceItem(15000, [layer("a", 10, 10), layer("b", 25, 20)], tiers, 2);
  assert.deepEqual(price.lines.map((l) => l.tier), ["A6", "A4"]);
  assert.equal(price.unit, 15000 + 2500 + 6000);
  assert.equal(price.total, 2 * 23500);
  assert.throws(() => priceItem(1, [layer("c", 50, 1)], tiers));
});

test("escalado y calidad", () => {
  assert.equal(upscaleFactor(512, 4), 1);
  assert.equal(upscaleFactor(512, 8), 4);
  assert.equal(upscaleFactor(512, 29.7), 4);
  assert.equal(upscaleFactor(256, 29.7), 16, "×4 deja 88 dpi: hace falta otra pasada");
  assert.equal(printQuality(512, 8), "ok");
  assert.equal(printQuality(512, 29.7), "upscale");
  assert.equal(printQuality(128, 42), "low");
});

import { layerFits, rotatedBox, visibleBox } from "./index.ts";

test("capa: puede pasarse del borde con el centro dentro del área", () => {
  const spec = { widthCm: 30, heightCm: 40, meshes: ["m"], uv: { u: 0, v: 0, width: 300, height: 400 } };
  const l = { ...layer("a", 20, 10), x: 15, y: 20 };
  assert.ok(layerFits(l, spec));
  const box = rotatedBox({ ...l, rotation: 90 });
  assert.ok(Math.abs(box.width - 10) < 1e-9 && Math.abs(box.height - 20) < 1e-9);
  assert.ok(layerFits({ ...l, x: 25 }, spec), "se pasa del borde derecho: se recorta");
  assert.ok(layerFits({ ...l, widthCm: 50, heightCm: 25 }, spec), "más grande que el área");
  assert.ok(!layerFits({ ...l, x: 31 }, spec), "centro fuera del área");
  assert.ok(!layerFits({ ...l, widthCm: 61, heightCm: 1 }, spec), "más del doble del área");
});

test("rango por la parte que se imprime", () => {
  const spec = { widthCm: 30, heightCm: 40 };
  const big = { ...layer("a", 50, 37.5), x: 15, y: 20 };
  const v = visibleBox(big, spec);
  assert.ok(Math.abs(v.width - 30) < 1e-9 && Math.abs(v.height - 37.5) < 1e-9);
  assert.equal(tierFor(big, tiers, spec)?.code, "A3");
  assert.equal(tierFor({ ...layer("b", 30, 20), x: 30, y: 10 }, tiers, spec)?.code, "A5", "media imagen fuera del área: se cobra 15 × 20 cm");
});

import { nest, type NestItem, type NestSheet } from "./index.ts";

/** Dentro de la plancha, sin superponerse y con la separación pedida. */
function checkSheets(sheets: NestSheet[], items: NestItem[], width: number, maxLength: number, gap: number) {
  const placed = sheets.flatMap((s) => s.placements);
  assert.deepEqual(placed.map((p) => p.id).sort(), items.map((i) => i.id).sort(), "todas las piezas, una vez");
  for (const sheet of sheets) {
    assert.ok(sheet.length <= maxLength);
    assert.equal(sheet.length, Math.max(...sheet.placements.map((p) => p.y + p.height)), "largo justo");
    sheet.placements.forEach((a, i) => {
      const item = items.find((it) => it.id === a.id)!;
      assert.deepEqual([a.width, a.height], a.rotated ? [item.height, item.width] : [item.width, item.height]);
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= width);
      for (const b of sheet.placements.slice(i + 1)) {
        const apart = a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y;
        assert.ok(apart, `${a.id} y ${b.id} se pisan`);
      }
    });
  }
}

test("plancha: muchas piezas sin pisarse, con buen aprovechamiento", () => {
  let seed = 7;
  const rnd = (min: number, max: number) => min + ((seed = (seed * 16807) % 2147483647) % (max - min + 1));
  const items = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, width: rnd(400, 3500), height: rnd(400, 4000) }));
  const sheets = nest(items, { width: 6850, maxLength: 59055, gap: 118 });
  checkSheets(sheets, items, 6850, 59055, 118);
  const used = items.reduce((s, i) => s + i.width * i.height, 0);
  const total = sheets.reduce((s, x) => s + x.length * 6850, 0);
  assert.ok(used / total > 0.75, `aprovechamiento ${(used / total).toFixed(2)}`);
});

test("plancha: gira lo que no entra derecho y rechaza lo que no entra de ninguna forma", () => {
  const items = [{ id: "a", width: 60, height: 30 }];
  const [sheet] = nest(items, { width: 58, maxLength: 500, gap: 1 });
  assert.equal(sheet.placements[0].rotated, true);
  assert.equal(sheet.length, 60);
  assert.throws(() => nest([{ id: "b", width: 60, height: 59 }], { width: 58, maxLength: 500, gap: 1 }), /no entra/);
});

test("plancha: pasa a otra cuando supera el largo máximo", () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, width: 50, height: 90 }));
  const sheets = nest(items, { width: 58, maxLength: 500, gap: 1 });
  checkSheets(sheets, items, 58, 500, 1);
  assert.equal(sheets.length, 3);
});

test("plancha: dos iguales entran una al lado de la otra", () => {
  const items = [{ id: "a", width: 28, height: 40 }, { id: "b", width: 28, height: 40 }];
  assert.equal(nest(items, { width: 58, maxLength: 500, gap: 1 })[0].length, 40);
  assert.deepEqual(nest([], { width: 58, maxLength: 500, gap: 1 }), []);
});

import { productUpdateSchema, shippingUpdateSchema, tierPricesSchema } from "./index.ts";

test("edición de productos, rangos y envíos: rechaza lo que rompería la tienda", () => {
  const product = { name: " Remera ", description: "", basePrice: 15000, sizes: ["S", "M"], colors: [{ name: "Negro", hex: "#111111" }], active: true };
  const ok = productUpdateSchema.parse(product);
  assert.equal(ok.name, "Remera");
  assert.equal(ok.description, null);
  for (const bad of [{ basePrice: 0 }, { basePrice: 10.5 }, { sizes: [] }, { sizes: ["S", "s "] }, { colors: [] }, { colors: [...product.colors, { name: "Otro", hex: "#111111" }] }]) {
    assert.ok(!productUpdateSchema.safeParse({ ...product, ...bad }).success, JSON.stringify(bad));
  }
  assert.ok(!tierPricesSchema.safeParse([{ code: "A4", price: -1 }]).success);
  assert.ok(!shippingUpdateSchema.safeParse([]).success);
  assert.ok(shippingUpdateSchema.safeParse([{ name: "Retiro", price: 0, needsAddress: false }]).success);
});
