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
  assert.equal(upscaleFactor(512, 8), 2);
  assert.equal(upscaleFactor(512, 29.7), 4);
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
