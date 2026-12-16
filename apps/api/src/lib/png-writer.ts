import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { rename } from "node:fs/promises";
import { finished } from "node:stream/promises";
import { crc32, createDeflate } from "node:zlib";

/**
 * Escribe un PNG RGBA fila por fila. Una plancha de 58 × 500 cm a 300 dpi ocupa 1,6 GB sin comprimir:
 * así nunca está entera en memoria.
 */
export async function writePng(file: string, width: number, height: number, dpi: number, rows: AsyncIterable<Buffer>) {
  const out = createWriteStream(`${file}.tmp`);
  const closed = finished(out);
  closed.catch(() => {}); // el error se informa al esperar `closed`
  const write = async (chunk: Buffer) => {
    if (!out.write(chunk)) await Promise.race([once(out, "drain"), closed]);
  };
  const chunk = async (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(data, crc32(head.subarray(4))), 0);
    await write(Buffer.concat([head, data, crc]));
  };

  try {
    await write(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
    await chunk("IHDR", ihdr);
    await chunk("sRGB", Buffer.from([0]));
    const phys = Buffer.alloc(9);
    const perMeter = Math.round(dpi / 0.0254);
    phys.writeUInt32BE(perMeter, 0);
    phys.writeUInt32BE(perMeter, 4);
    phys[8] = 1; // píxeles por metro
    await chunk("pHYs", phys);

    const deflate = createDeflate({ level: 6, chunkSize: 256 * 1024 });
    const idat = (async () => {
      for await (const data of deflate) await chunk("IDAT", data as Buffer);
    })();
    const feed = (async () => {
      const stride = width * 4;
      let previous: Buffer = Buffer.alloc(stride);
      let count = 0;
      for await (const block of rows) {
        const lines = block.length / stride;
        const filtered = Buffer.alloc(lines * (stride + 1));
        for (let y = 0; y < lines; y++) {
          const row = block.subarray(y * stride, (y + 1) * stride);
          filterRow(row, previous, filtered.subarray(y * (stride + 1), (y + 1) * (stride + 1)));
          previous = row;
        }
        count += lines;
        if (!deflate.write(filtered)) await once(deflate, "drain");
      }
      if (count !== height) throw new Error(`PNG incompleto: ${count} de ${height} filas`);
      deflate.end();
    })();
    await Promise.all([feed.catch((err) => { deflate.destroy(err); throw err; }), idat]);
    await chunk("IEND", Buffer.alloc(0));
    out.end();
    await closed;
  } catch (err) {
    out.destroy();
    throw err;
  }
  await rename(`${file}.tmp`, file);
}

/** Filtro Sub o Up, el que deje valores más chicos (comprime mejor). */
function filterRow(row: Buffer, previous: Buffer, target: Buffer) {
  let sub = 0;
  let up = 0;
  // Alcanza con una muestra de la fila para elegir
  for (let i = 4; i < row.length; i += 7) {
    const s = (row[i] - row[i - 4]) & 255;
    const u = (row[i] - previous[i]) & 255;
    sub += s < 128 ? s : 256 - s;
    up += u < 128 ? u : 256 - u;
  }
  if (up <= sub) {
    target[0] = 2;
    for (let i = 0; i < row.length; i++) target[i + 1] = row[i] - previous[i];
  } else {
    target[0] = 1;
    for (let i = 0; i < row.length; i++) target[i + 1] = row[i] - (i < 4 ? 0 : row[i - 4]);
  }
}
