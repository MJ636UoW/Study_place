/**
 * Pure TypeScript ISO/IEC 18004 QR Code Matrix Generator (Byte mode, ECC Level L, Versions 1–6).
 * Supports payloads up to 134 UTF-8 bytes with zero external dependencies.
 */

interface VersionSpec {
  version: number;
  size: number;
  blocks: number;
  dataPerBlock: number;
  eccPerBlock: number;
  alignmentCenters: number[];
}

const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, blocks: 1, dataPerBlock: 19, eccPerBlock: 7, alignmentCenters: [] },
  { version: 2, size: 25, blocks: 1, dataPerBlock: 34, eccPerBlock: 10, alignmentCenters: [6, 18] },
  { version: 3, size: 29, blocks: 1, dataPerBlock: 55, eccPerBlock: 15, alignmentCenters: [6, 22] },
  { version: 4, size: 33, blocks: 1, dataPerBlock: 80, eccPerBlock: 20, alignmentCenters: [6, 26] },
  { version: 5, size: 37, blocks: 1, dataPerBlock: 108, eccPerBlock: 26, alignmentCenters: [6, 30] },
  { version: 6, size: 41, blocks: 2, dataPerBlock: 68, eccPerBlock: 18, alignmentCenters: [6, 34] },
];

// GF(256) with primitive polynomial 0x11d (285)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function getGeneratorPoly(eccCount: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < eccCount; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeEcc(data: Uint8Array, eccCount: number): Uint8Array {
  const gen = getGeneratorPoly(eccCount);
  const res = new Uint8Array(data.length + eccCount);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function encodeBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): number[] {
  const totalDataBytes = spec.blocks * spec.dataPerBlock;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode: Byte (0100), Length (8 bits for versions 1-9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  // Terminator up to 4 zeros
  const maxBits = totalDataBytes * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dataBytes.push(b);
  }

  // Pad codewords 0xec, 0x11
  let padToggle = 0;
  while (dataBytes.length < totalDataBytes) {
    dataBytes.push(padToggle % 2 === 0 ? 0xec : 0x11);
    padToggle++;
  }

  // Split into RS blocks & interleave
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = new Uint8Array(dataBytes.slice(b * spec.dataPerBlock, (b + 1) * spec.dataPerBlock));
    dataBlocks.push(slice);
    eccBlocks.push(computeEcc(slice, spec.eccPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < spec.dataPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(eccBlocks[b][i]);
  }
  return interleaved;
}

function computeFormatBits(maskPattern: number): number {
  // ECC L = 01
  const data = (0b01 << 3) | maskPattern;
  let d = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((d >>> i) & 1) {
      d ^= poly << (i - 10);
    }
  }
  return ((data << 10) | d) ^ 0b101010000010010;
}

function drawFinder(
  modules: boolean[][],
  isFunction: boolean[][],
  top: number,
  left: number
) {
  const size = modules.length;
  for (let dy = -1; dy <= 7; dy++) {
    for (let dx = -1; dx <= 7; dx++) {
      const y = top + dy;
      const x = left + dx;
      if (y < 0 || y >= size || x < 0 || x >= size) continue;
      const dark =
        dx >= 0 &&
        dx <= 6 &&
        dy >= 0 &&
        dy <= 6 &&
        (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      modules[y][x] = dark;
      isFunction[y][x] = true;
    }
  }
}

function drawAlignment(
  modules: boolean[][],
  isFunction: boolean[][],
  cy: number,
  cx: number
) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dark = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
      modules[cy + dy][cx + dx] = dark;
      isFunction[cy + dy][cx + dx] = true;
    }
  }
}

function drawFormatBits(modules: boolean[][], isFunction: boolean[][], maskPattern: number) {
  const size = modules.length;
  const bits = computeFormatBits(maskPattern);
  const getBit = (idx: number) => ((bits >>> idx) & 1) === 1;

  // ISO/IEC 18004 Section 7.9: bit 14 is MSB, bit 0 is LSB.
  // Copy 1: around top-left finder pattern
  for (let c = 0; c <= 5; c++) {
    modules[8][c] = getBit(14 - c);
    isFunction[8][c] = true;
  }
  modules[8][7] = getBit(8);
  isFunction[8][7] = true;
  modules[8][8] = getBit(7);
  isFunction[8][8] = true;
  modules[7][8] = getBit(6);
  isFunction[7][8] = true;
  for (let r = 5; r >= 0; r--) {
    modules[r][8] = getBit(r);
    isFunction[r][8] = true;
  }

  // Copy 2: bottom-left (bits 0..6 from bottom upward) and top-right (bits 7..14 from left rightward)
  for (let i = 0; i < 7; i++) {
    modules[size - 1 - i][8] = getBit(i);
    isFunction[size - 1 - i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    modules[8][size - 8 + i] = getBit(7 + i);
    isFunction[8][size - 8 + i] = true;
  }

  // Always-dark module at (4*version + 9, 8) === (size - 8, 8)
  modules[size - 8][8] = true;
  isFunction[size - 8][8] = true;
}

function shouldFlipMask(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function computePenalty(modules: boolean[][]): number {
  const n = modules.length;
  let penalty = 0;
  for (let r = 0; r < n; r++) {
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (modules[r][c] === modules[r][c - 1]) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c++) {
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (modules[r][c] === modules[r - 1][c]) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const color = modules[r][c];
      if (modules[r][c + 1] === color && modules[r + 1][c] === color && modules[r + 1][c + 1] === color) {
        penalty += 3;
      }
    }
  }
  return penalty;
}

export function generateQrMatrix(text: string): boolean[][] {
  const rawBytes = encodeBytes(text || "ESZ-DOOR-SDE7261100184");
  const bytes = rawBytes.length > 134 ? rawBytes.slice(0, 134) : rawBytes;

  // Choose smallest version fitting payload (12 header bits + 8*len bits <= totalDataBytes * 8)
  const spec =
    VERSION_SPECS.find((s) => 12 + bytes.length * 8 <= s.blocks * s.dataPerBlock * 8) ||
    VERSION_SPECS[VERSION_SPECS.length - 1];

  const size = spec.size;
  const base = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc = Array.from({ length: size }, () => Array(size).fill(false));

  // Finders
  drawFinder(base, isFunc, 0, 0);
  drawFinder(base, isFunc, 0, size - 7);
  drawFinder(base, isFunc, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    base[6][i] = dark;
    isFunc[6][i] = true;
    base[i][6] = dark;
    isFunc[i][6] = true;
  }

  // Alignment patterns
  for (const cy of spec.alignmentCenters) {
    for (const cx of spec.alignmentCenters) {
      if (
        (cy === 6 && cx === 6) ||
        (cy === 6 && cx === size - 7) ||
        (cy === size - 7 && cx === 6)
      ) {
        continue;
      }
      drawAlignment(base, isFunc, cy, cx);
    }
  }

  // Reserve format info cells before zigzag placement
  drawFormatBits(base, isFunc, 0);

  const codewords = buildCodewords(bytes, spec);
  const bitStream: boolean[] = [];
  for (const cw of codewords) {
    for (let b = 7; b >= 0; b--) {
      bitStream.push(((cw >>> b) & 1) === 1);
    }
  }

  // Zigzag placement
  let bitIdx = 0;
  let upward = true;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (const c of [rightCol, rightCol - 1]) {
        if (!isFunc[r][c]) {
          base[r][c] = bitIdx < bitStream.length ? bitStream[bitIdx++] : false;
        }
      }
    }
    upward = !upward;
  }

  // Select mask pattern with lowest penalty
  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = base;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row, r) =>
      row.map((val, c) => (!isFunc[r][c] && shouldFlipMask(mask, r, c) ? !val : val))
    );
    drawFormatBits(candidate, isFunc, mask);
    const score = computePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  void bestMask;
  return bestMatrix;
}
