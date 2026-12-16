/**
 * Acomoda las estampas en planchas de ancho fijo gastando el menor largo posible.
 * Heurística "skyline": cada pieza va donde su borde de abajo queda más arriba, girada 90° si conviene.
 * Se prueban varios órdenes y se queda con el mejor. Las unidades son libres (se usa con píxeles enteros).
 */
export type NestItem = { id: string; width: number; height: number };
export type NestPlacement = { id: string; x: number; y: number; width: number; height: number; rotated: boolean };
export type NestSheet = { length: number; placements: NestPlacement[] };
export type NestOptions = { width: number; maxLength: number; gap: number };

/** Tramo del perfil: de x a x+width está ocupado hasta y. */
type Segment = { x: number; y: number; width: number };
/** Giro de cada pieza: lo que convenga al colocarla, o fijo con el lado mayor a lo alto o a lo ancho. */
type Turn = "auto" | "tall" | "wide";
type Entry = { item: NestItem; turn: Turn };
type Sheet = { skyline: Segment[]; placements: NestPlacement[] };

/** Mejor lugar para un rectángulo w×h en el perfil, o null si no entra a lo ancho. */
function findSpot(skyline: Segment[], w: number, h: number, binWidth: number) {
  let best: { x: number; y: number; waste: number } | null = null;
  for (let i = 0; i < skyline.length; i++) {
    const x = skyline[i].x;
    if (x + w > binWidth) break;
    let y = 0;
    for (let j = i; j < skyline.length && skyline[j].x < x + w; j++) y = Math.max(y, skyline[j].y);
    let waste = 0;
    for (let j = i; j < skyline.length && skyline[j].x < x + w; j++) {
      waste += (y - skyline[j].y) * (Math.min(x + w, skyline[j].x + skyline[j].width) - skyline[j].x);
    }
    if (!best || y + h < best.y + h || (y === best.y && waste < best.waste)) best = { x, y, waste };
  }
  return best;
}

function occupy(skyline: Segment[], x: number, width: number, top: number): Segment[] {
  const next: Segment[] = [];
  for (const s of skyline) {
    const end = s.x + s.width;
    if (end <= x || s.x >= x + width) {
      next.push(s);
      continue;
    }
    if (s.x < x) next.push({ x: s.x, y: s.y, width: x - s.x });
    if (end > x + width) next.push({ x: x + width, y: s.y, width: end - x - width });
  }
  next.push({ x, y: top, width });
  next.sort((a, b) => a.x - b.x);
  return next.reduce<Segment[]>((merged, s) => {
    const last = merged.at(-1);
    if (last && last.y === s.y) last.width += s.width;
    else merged.push({ ...s });
    return merged;
  }, []);
}

function pack(entries: readonly Entry[], { width, maxLength, gap }: NestOptions): NestSheet[] {
  // La separación se suma a cada pieza; la plancha también crece en una, así no se pierde contra el borde
  const binWidth = width + gap;
  const sheets: Sheet[] = [];
  for (const { item, turn } of entries) {
    const fitting = [
      { w: item.width, h: item.height, rotated: false },
      ...(item.width === item.height ? [] : [{ w: item.height, h: item.width, rotated: true }]),
    ].filter((t) => t.w <= width && t.h <= maxLength);
    if (!fitting.length) throw new Error(`La pieza ${item.id} no entra en la plancha`);
    const wanted = fitting.filter((t) => turn === "auto" || (turn === "tall" ? t.h >= t.w : t.w >= t.h));
    const tries = wanted.length ? wanted : fitting;

    const place = (sheet: Sheet) => {
      let best: { x: number; y: number; waste: number; w: number; h: number; rotated: boolean } | null = null;
      for (const t of tries) {
        const spot = findSpot(sheet.skyline, t.w + gap, t.h + gap, binWidth);
        if (!spot || spot.y + t.h > maxLength) continue;
        if (!best || spot.y + t.h < best.y + best.h || (spot.y + t.h === best.y + best.h && spot.waste < best.waste)) best = { ...spot, ...t };
      }
      if (!best) return false;
      sheet.placements.push({ id: item.id, x: best.x, y: best.y, width: best.w, height: best.h, rotated: best.rotated });
      sheet.skyline = occupy(sheet.skyline, best.x, best.w + gap, best.y + best.h + gap);
      return true;
    };
    if (sheets.some(place)) continue;
    const sheet: Sheet = { skyline: [{ x: 0, y: 0, width: binWidth }], placements: [] };
    sheets.push(sheet);
    place(sheet);
  }
  return sheets.map(({ placements }) => ({ placements, length: Math.max(...placements.map((p) => p.y + p.height)) }));
}

export function nest(items: readonly NestItem[], options: NestOptions): NestSheet[] {
  if (!items.length) return [];
  const orders: ((i: NestItem) => number)[] = [
    (i) => Math.max(i.width, i.height),
    (i) => i.width * i.height,
    (i) => Math.min(i.width, i.height),
    (i) => i.width + i.height,
    (i) => i.height,
    (i) => i.width,
  ];
  const score = (sheets: NestSheet[]) => sheets.reduce((sum, s) => sum + s.length, 0);
  let best: NestSheet[] | undefined;
  let bestEntries: Entry[] = [];
  const attempt = (entries: Entry[]) => {
    const sheets = pack(entries, options);
    if (best && (sheets.length > best.length || (sheets.length === best.length && score(sheets) >= score(best)))) return;
    best = sheets;
    bestEntries = entries;
  };
  for (const key of orders) {
    const sorted = [...items].sort((a, b) => key(b) - key(a));
    for (const turn of ["auto", "tall", "wide"] as const) attempt(sorted.map((item) => ({ item, turn })));
  }

  // Mejora: intercambiar o girar piezas de la mejor solución. La semilla fija hace que el resultado sea repetible
  let seed = 1;
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  const rounds = items.length < 2 ? 0 : Math.min(600, Math.floor(60_000 / items.length));
  for (let i = 0; i < rounds; i++) {
    const entries = [...bestEntries];
    const a = random(entries.length);
    const b = random(entries.length);
    if (a === b) entries[a] = { ...entries[a], turn: (["auto", "tall", "wide"] as const)[random(3)] };
    else {
      [entries[a], entries[b]] = [entries[b], entries[a]];
      if (random(2)) entries[a] = { ...entries[a], turn: (["auto", "tall", "wide"] as const)[random(3)] };
    }
    attempt(entries);
  }
  return best!;
}
