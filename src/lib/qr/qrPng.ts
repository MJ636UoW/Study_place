import { deflateSync } from "zlib";
import { generateQrMatrix } from "./qrGenerator";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const crcInput = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a crisp black-on-white grayscale PNG buffer of a QR code with a 4-module quiet zone.
 * Used by /api/door/qr-image so confirmation emails display a real HTTPS PNG QR in all mail clients.
 */
export function generateQrPngBuffer(text: string, scale = 8): Buffer {
  const matrix = generateQrMatrix(text);
  const n = matrix.length;
  const quiet = 4;
  const totalModules = n + quiet * 2;
  const pxSize = totalModules * scale;

  // Grayscale (color type 0), 8-bit depth: 1 byte filter + pxSize bytes per scanline
  const stride = 1 + pxSize;
  const raw = Buffer.alloc(stride * pxSize, 255);

  for (let py = 0; py < pxSize; py++) {
    const rowOffset = py * stride;
    raw[rowOffset] = 0; // filter type None
    const mr = Math.floor(py / scale) - quiet;
    if (mr < 0 || mr >= n) continue;

    for (let c = 0; c < n; c++) {
      if (matrix[mr][c]) {
        const startX = rowOffset + 1 + (c + quiet) * scale;
        raw.fill(15, startX, startX + scale); // deep charcoal/black #0f0f0f
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(pxSize, 0);
  ihdr.writeUInt32BE(pxSize, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
