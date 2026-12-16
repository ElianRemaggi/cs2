/**
 * Convierte el escote en V del modelo de remera en cuello redondo.
 *
 * El frente (malla "37") tiene UV = mm del molde. El escote en V va de los puntos de cuello
 * (u≈±93, v≈-423) hasta el centro (u=0, v≈-293). Se define un cuello redondo (media elipse de
 * ancho NECK_HALF_WIDTH y caída NECK_DROP) y se estira la parte de arriba del frente para que su
 * borde siga esa curva: cada vértice se corre en v según cuánto difiere la curva nueva de la V a su
 * altura, con peso 1 en el borde y 0 en v = FIXED_BELOW (de ahí para abajo, el área de estampa, no
 * cambia nada). En 3D se mueve a lo largo de la superficie usando la derivada local dP/dv.
 * El ribete del escote (dos medias piezas) sigue el desplazamiento del borde del frente más cercano.
 *
 * Uso: node scripts/round-neck.cjs <entrada.glb> <salida.glb>
 */
const fs = require("node:fs");

const NECK_HALF_WIDTH = 92; // mm: mitad del ancho del cuello en el frente
const NECK_POINT_V = -423; // v del punto de cuello (donde el ribete se une con el hombro)
const NECK_DROP = 75; // mm: caída del cuello redondo en el centro del frente
const FIXED_BELOW = -240; // v desde donde para abajo el frente no se toca

const FRONT = "37";
const BINDINGS = ["Pattern2D_768516", "Pattern2D_768528"];

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Uso: node scripts/round-neck.cjs <entrada.glb> <salida.glb>");

// ---------- lectura del GLB ----------
const glb = fs.readFileSync(input);
const jsonLen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.toString("utf8", 20, 20 + jsonLen));
const binHeader = 20 + jsonLen;
const bin = Buffer.from(glb.subarray(binHeader + 8, binHeader + 8 + glb.readUInt32LE(binHeader)));

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function view(index) {
  const a = gltf.accessors[index];
  const bv = gltf.bufferViews[a.bufferView];
  const n = COMPONENTS[a.type];
  const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
  const stride = bv.byteStride || n * size;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const at = (k, c) => base + k * stride + c * size;
  const read = (k, c) =>
    a.componentType === 5126 ? bin.readFloatLE(at(k, c))
      : a.componentType === 5125 ? bin.readUInt32LE(at(k, c))
        : a.componentType === 5123 ? bin.readUInt16LE(at(k, c))
          : bin[at(k, c)];
  const write = (k, c, value) => bin.writeFloatLE(value, at(k, c));
  return { a, n, count: a.count, read, write };
}
const vec = (v, k) => Array.from({ length: v.n }, (_, c) => v.read(k, c));

const meshByName = (name) => {
  const mesh = gltf.meshes.find((m) => m.name === name);
  if (!mesh) throw new Error(`No está la malla ${name}`);
  return mesh;
};

// ---------- frente ----------
const front = meshByName(FRONT);
const posIndex = front.primitives[0].attributes.POSITION;
const uvIndex = front.primitives[0].attributes.TEXCOORD_0;
if (!front.primitives.every((p) => p.attributes.POSITION === posIndex && p.attributes.TEXCOORD_0 === uvIndex)) {
  throw new Error("Las primitivas del frente no comparten vértices: el script no contempla ese caso");
}
const P = view(posIndex);
const UV = view(uvIndex);
const pos = Array.from({ length: P.count }, (_, k) => vec(P, k));
const uv = Array.from({ length: UV.count }, (_, k) => vec(UV, k));

// Borde del escote en V: aristas de un solo triángulo, en la zona del cuello
const edgeCount = new Map();
for (const prim of front.primitives) {
  const idx = view(prim.indices);
  for (let t = 0; t < idx.count; t += 3) {
    const tri = [idx.read(t, 0), idx.read(t + 1, 0), idx.read(t + 2, 0)];
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
    }
  }
}
const vNeck = [];
for (const [key, c] of edgeCount) {
  if (c !== 1) continue;
  for (const k of key.split("_").map(Number)) {
    const [u, v] = uv[k];
    if (Math.abs(u) <= NECK_HALF_WIDTH + 2 && v < FIXED_BELOW && v > NECK_POINT_V - 5) vNeck.push([u, v]);
  }
}
vNeck.sort((p, q) => p[0] - q[0]);
if (vNeck.length < 10) throw new Error("No se encontró el borde del escote en V");

/** Altura (v) del borde en V a la abscisa u, interpolada entre los puntos del borde. */
function vEdgeRaw(u) {
  const x = Math.max(vNeck[0][0], Math.min(vNeck[vNeck.length - 1][0], u));
  for (let i = 1; i < vNeck.length; i++) {
    const [u0, v0] = vNeck[i - 1], [u1, v1] = vNeck[i];
    if (x <= u1) return u1 === u0 ? Math.max(v0, v1) : v0 + ((v1 - v0) * (x - u0)) / (u1 - u0);
  }
  return vNeck[vNeck.length - 1][1];
}
// Versión suavizada (promedio móvil de ±6 mm) para que el borde nuevo no herede el serrucho de la malla
const EDGE_TABLE = new Map();
for (let u = -120; u <= 120; u++) {
  let sum = 0;
  for (let k = -6; k <= 6; k++) sum += vEdgeRaw(u + k);
  EDGE_TABLE.set(u, sum / 13);
}
function vEdge(u) {
  const a = Math.floor(Math.max(-120, Math.min(119, u)));
  const f = u - a;
  return EDGE_TABLE.get(a) * (1 - f) + EDGE_TABLE.get(a + 1) * f;
}
/** Altura del cuello redondo nuevo: media elipse. */
function vRound(u) {
  const r = Math.min(1, Math.abs(u) / NECK_HALF_WIDTH);
  return NECK_POINT_V + NECK_DROP * Math.sqrt(1 - r * r);
}
const smooth = (t) => t * t * (3 - 2 * t);
/** Desplazamiento en v (mm) del vértice del frente en (u, v). */
function deltaV(u, v) {
  if (Math.abs(u) >= NECK_HALF_WIDTH || v >= FIXED_BELOW) return 0;
  const edge = vEdge(u);
  const t = Math.max(0, Math.min(1, (v - FIXED_BELOW) / (edge - FIXED_BELOW)));
  // cerca de los puntos de cuello la corrección se apaga para no tocar la costura del hombro
  const side = 1 - smooth(Math.max(0, (Math.abs(u) - (NECK_HALF_WIDTH - 15)) / 15));
  return (vRound(u) - edge) * smooth(t) * side;
}

// Superficie original como función del molde: posición 3D en (u, v) por interpolación baricéntrica
const CELL = 5;
const grid = new Map();
const tris = [];
{
  const idx = view(front.primitives[0].indices);
  for (let t = 0; t < idx.count; t += 3) {
    const tri = [idx.read(t, 0), idx.read(t + 1, 0), idx.read(t + 2, 0)];
    const us = tri.map((i) => uv[i][0]), vs = tri.map((i) => uv[i][1]);
    const id = tris.push(tri) - 1;
    for (let gx = Math.floor(Math.min(...us) / CELL); gx <= Math.floor(Math.max(...us) / CELL); gx++) {
      for (let gy = Math.floor(Math.min(...vs) / CELL); gy <= Math.floor(Math.max(...vs) / CELL); gy++) {
        const key = `${gx},${gy}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(id);
      }
    }
  }
}
function surface(u, v) {
  for (const id of grid.get(`${Math.floor(u / CELL)},${Math.floor(v / CELL)}`) || []) {
    const [a, b, c] = tris[id];
    const [ua, va] = uv[a], [ub, vb] = uv[b], [uc, vc] = uv[c];
    const det = (vb - vc) * (ua - uc) + (uc - ub) * (va - vc);
    if (Math.abs(det) < 1e-9) continue;
    const l1 = ((vb - vc) * (u - uc) + (uc - ub) * (v - vc)) / det;
    const l2 = ((vc - va) * (u - uc) + (ua - uc) * (v - vc)) / det;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    return [0, 1, 2].map((k) => l1 * pos[a][k] + l2 * pos[b][k] + l3 * pos[c][k]);
  }
  return null;
}
/** Posición 3D en (u, v): sobre la tela si existe; en el hueco de la V se extrapola desde el borde. */
function place(u, v) {
  const edge = vEdge(u) + 3;
  if (v >= edge) {
    const hit = surface(u, v);
    if (hit) return hit;
  }
  const near = surface(u, edge), far = surface(u, edge + 25);
  if (!near || !far) return null;
  return [0, 1, 2].map((k) => near[k] + ((near[k] - far[k]) / -25) * (v - edge));
}

const frontShift = []; // [x, y, z, dx, dy, dz] de los vértices del frente que se movieron
let moved = 0, missed = 0;
for (let k = 0; k < P.count; k++) {
  const [u, v] = uv[k];
  const dv = deltaV(u, v);
  if (Math.abs(dv) < 0.01) continue;
  // dónde estaba este punto del molde y dónde queda: se aplica la diferencia a la posición real
  const from = place(u, v), to = place(u, v + dv);
  if (!from || !to) { missed++; continue; }
  const d = [0, 1, 2].map((c) => to[c] - from[c]);
  frontShift.push([...pos[k], ...d]);
  for (let c = 0; c < 3; c++) P.write(k, c, pos[k][c] + d[c]);
  UV.write(k, 1, v + dv);
  moved++;
}
if (missed) console.warn(`Aviso: ${missed} vértices del frente sin posición calculable, quedaron igual`);

// ---------- ribete del escote: sigue al borde del frente más cercano ----------
const edgeShift = frontShift;
let movedBinding = 0;
for (const name of BINDINGS) {
  const mesh = meshByName(name);
  const index = mesh.primitives[0].attributes.POSITION;
  if (!mesh.primitives.every((p) => p.attributes.POSITION === index)) throw new Error(`${name}: primitivas con vértices distintos`);
  const B = view(index);
  for (let k = 0; k < B.count; k++) {
    const p = vec(B, k);
    // promedio ponderado de los 6 vértices movidos más cercanos del frente
    const near = edgeShift
      .map((s) => ({ s, d2: (s[0] - p[0]) ** 2 + (s[1] - p[1]) ** 2 + (s[2] - p[2]) ** 2 }))
      .sort((a, b) => a.d2 - b.d2)
      .slice(0, 6);
    if (!near.length || near[0].d2 > 0.03 ** 2) continue;
    let w = 0;
    const d = [0, 0, 0];
    for (const { s, d2 } of near) { const wi = 1 / (Math.sqrt(d2) + 1e-4); w += wi; for (let c = 0; c < 3; c++) d[c] += s[3 + c] * wi; }
    for (let c = 0; c < 3; c++) B.write(k, c, p[c] + d[c] / w);
    movedBinding++;
  }
  updateBounds(index);
}
updateBounds(posIndex);
updateBounds(uvIndex);

function updateBounds(index) {
  const v = view(index);
  const min = Array(v.n).fill(Infinity), max = Array(v.n).fill(-Infinity);
  for (let k = 0; k < v.count; k++) for (let c = 0; c < v.n; c++) { const x = v.read(k, c); if (x < min[c]) min[c] = x; if (x > max[c]) max[c] = x; }
  if (v.a.min) v.a.min = min;
  if (v.a.max) v.a.max = max;
}

// ---------- escritura ----------
gltf.asset.generator = "remeras-cs2 (derivado de prashant3285/garment, MIT; cuello redondo)";
let json = Buffer.from(JSON.stringify(gltf), "utf8");
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const binPadded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4, 0)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + binPadded.length, 8);
const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
fs.writeFileSync(output, Buffer.concat([header, chunk(0x4e4f534a, json), chunk(0x004e4942, binPadded)]));
console.log(`Frente: ${moved} vértices movidos; ribete: ${movedBinding}. Escote: centro v ${vEdge(0).toFixed(0)} → ${vRound(0).toFixed(0)}`);
