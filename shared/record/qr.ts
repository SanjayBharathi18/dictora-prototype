/**
 * A small QR code encoder (ISO/IEC 18004) for the share QR (CH-10.R1.1): byte mode, versions 1–10 (up to 213
 * bytes at level M, far more than a share link needs), any error-correction level, and the mask chosen by the
 * standard penalty rules. Pure, so the patient app draws it with no new dependency, and it is tested
 * module for module against the `qrcode` package the consult page already uses.
 *
 *   qrSvg(qrEncode("https://dictora.example/record/?t=abc")) → "<svg …>"
 */

export type QrEcl = "L" | "M" | "Q" | "H";

export type QrMatrix = {
  version: number;
  ecl: QrEcl;
  mask: number;
  size: number;
  /** `modules[row][col]` is true for a dark module. */
  modules: boolean[][];
};

export const QR_MAX_VERSION = 10;

/** The format-information bits of each level. */
const ECL_BITS: Record<QrEcl, number> = { L: 1, M: 0, Q: 3, H: 2 };

/** Per version 1–10: [EC codewords per block, blocks in group 1, data codewords each, group 2 blocks, data each]. */
type Blocks = readonly [number, number, number, number, number];
const BLOCKS: Record<QrEcl, readonly Blocks[]> = {
  L: [
    [7, 1, 19, 0, 0],
    [10, 1, 34, 0, 0],
    [15, 1, 55, 0, 0],
    [20, 1, 80, 0, 0],
    [26, 1, 108, 0, 0],
    [18, 2, 68, 0, 0],
    [20, 2, 78, 0, 0],
    [24, 2, 97, 0, 0],
    [30, 2, 116, 0, 0],
    [18, 2, 68, 2, 69],
  ],
  M: [
    [10, 1, 16, 0, 0],
    [16, 1, 28, 0, 0],
    [26, 1, 44, 0, 0],
    [18, 2, 32, 0, 0],
    [24, 2, 43, 0, 0],
    [16, 4, 27, 0, 0],
    [18, 4, 31, 0, 0],
    [22, 2, 38, 2, 39],
    [22, 3, 36, 2, 37],
    [26, 4, 43, 1, 44],
  ],
  Q: [
    [13, 1, 13, 0, 0],
    [22, 1, 22, 0, 0],
    [18, 2, 17, 0, 0],
    [26, 2, 24, 0, 0],
    [18, 2, 15, 2, 16],
    [24, 4, 19, 0, 0],
    [18, 2, 14, 4, 15],
    [22, 4, 18, 2, 19],
    [20, 4, 16, 4, 17],
    [24, 6, 19, 2, 20],
  ],
  H: [
    [17, 1, 9, 0, 0],
    [28, 1, 16, 0, 0],
    [22, 2, 13, 0, 0],
    [16, 4, 9, 0, 0],
    [22, 2, 11, 2, 12],
    [28, 4, 15, 0, 0],
    [26, 4, 13, 1, 14],
    [26, 4, 14, 2, 15],
    [24, 4, 12, 4, 13],
    [28, 6, 15, 2, 16],
  ],
};

/** Centre rows and columns of the alignment patterns, per version 1–10. */
const ALIGNMENT: readonly (readonly number[])[] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

// ---------------------------------------------------------------- GF(256) and Reed–Solomon

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
}

const gfMul = (a: number, b: number): number => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

/** The generator polynomial (x − α⁰)…(x − αⁿ⁻¹), highest power first. */
function generator(n: number): number[] {
  let poly = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j]! ^= poly[j]!;
      next[j + 1]! ^= gfMul(poly[j]!, EXP[i]!);
    }
    poly = next;
  }
  return poly;
}

/** The `n` error-correction codewords of one block: the remainder of data·xⁿ divided by the generator. */
function ecCodewords(data: readonly number[], n: number): number[] {
  const gen = generator(n);
  const rest = [...data, ...new Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const coef = rest[i]!;
    if (coef) for (let j = 0; j < gen.length; j++) rest[i + j]! ^= gfMul(gen[j]!, coef);
  }
  return rest.slice(data.length);
}

// ---------------------------------------------------------------- data codewords

const dataCapacity = (b: Blocks) => b[1] * b[2] + b[3] * b[4];
const countBits = (version: number) => (version < 10 ? 8 : 16);

/** The smallest version whose data capacity holds the bytes in byte mode. */
function pickVersion(length: number, ecl: QrEcl): number {
  for (let v = 1; v <= QR_MAX_VERSION; v++) {
    if (4 + countBits(v) + length * 8 <= dataCapacity(BLOCKS[ecl][v - 1]!) * 8) return v;
  }
  throw new Error(`QR: ${length} bytes don't fit a version ${QR_MAX_VERSION} code at level ${ecl}`);
}

/** Mode, count, bytes, terminator, then 0xEC/0x11 padding up to the data capacity. */
function dataCodewords(bytes: Uint8Array, version: number, ecl: QrEcl): number[] {
  const capacity = dataCapacity(BLOCKS[ecl][version - 1]!);
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, countBits(version));
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; out.length < capacity; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** Split into blocks, add each block's EC codewords, and interleave both column by column. */
function finalCodewords(data: readonly number[], version: number, ecl: QrEcl): number[] {
  const [ec, g1, d1, g2, d2] = BLOCKS[ecl][version - 1]!;
  const blocks: number[][] = [];
  let at = 0;
  for (let i = 0; i < g1 + g2; i++) {
    const length = i < g1 ? d1 : d2;
    blocks.push(data.slice(at, at + length));
    at += length;
  }
  const ecBlocks = blocks.map((b) => ecCodewords(b, ec));
  const out: number[] = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.length) out.push(b[i]!);
  for (let i = 0; i < ec; i++) for (const e of ecBlocks) out.push(e[i]!);
  return out;
}

// ---------------------------------------------------------------- format and version information

/** 5 bits (level, mask) + a BCH(15,5) remainder, XORed with the fixed mask. */
function formatBits(ecl: QrEcl, mask: number): number {
  const data = (ECL_BITS[ecl] << 3) | mask;
  let rest = data << 10;
  for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
  return ((data << 10) | rest) ^ 0x5412;
}

/** 6 bits of version + a BCH(18,6) remainder (versions 7 and up). */
function versionBits(version: number): number {
  let rest = version << 12;
  for (let i = 17; i >= 12; i--) if ((rest >> i) & 1) rest ^= 0x1f25 << (i - 12);
  return (version << 12) | rest;
}

// ---------------------------------------------------------------- the symbol

const MASKS: readonly ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function createGrid(size: number) {
  const dark = new Uint8Array(size * size);
  const fixed = new Uint8Array(size * size);
  return {
    size,
    dark,
    get: (r: number, c: number) => dark[r * size + c]!,
    isFixed: (r: number, c: number) => fixed[r * size + c] === 1,
    /** A function module: it is never masked and never holds data. */
    fix(r: number, c: number, on: boolean) {
      dark[r * size + c] = on ? 1 : 0;
      fixed[r * size + c] = 1;
    },
    set(r: number, c: number, on: boolean) {
      dark[r * size + c] = on ? 1 : 0;
    },
  };
}
type Grid = ReturnType<typeof createGrid>;

function placeFunctionPatterns(g: Grid, version: number): void {
  const { size } = g;
  // Finder patterns with their light separators, at three corners.
  for (const [row, col] of [
    [0, 0],
    [size - 7, 0],
    [0, size - 7],
  ] as const) {
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const ring = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6));
        g.fix(rr, cc, ring || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      }
  }
  // Timing patterns.
  for (let i = 8; i < size - 8; i++) {
    g.fix(i, 6, i % 2 === 0);
    g.fix(6, i, i % 2 === 0);
  }
  // Alignment patterns, except where a finder pattern is.
  const centres = ALIGNMENT[version - 1]!;
  const first = centres[0];
  const last = centres[centres.length - 1];
  for (const r of centres)
    for (const c of centres) {
      if ((r === first && c === first) || (r === first && c === last) || (r === last && c === first))
        continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++)
          g.fix(r + dr, c + dc, Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0));
    }
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const on = ((bits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      g.fix(a, b, on);
      g.fix(b, a, on);
    }
  }
}

/** The 15 format bits, twice, and the dark module beside the bottom-left finder. */
function placeFormat(g: Grid, ecl: QrEcl, mask: number): void {
  const { size } = g;
  const bits = formatBits(ecl, mask);
  for (let i = 0; i < 15; i++) {
    const on = ((bits >> i) & 1) === 1;
    if (i < 6) g.fix(i, 8, on);
    else if (i < 8) g.fix(i + 1, 8, on);
    else g.fix(size - 15 + i, 8, on);
    if (i < 8) g.fix(8, size - 1 - i, on);
    else if (i === 8) g.fix(8, 7, on);
    else g.fix(8, 14 - i, on);
  }
  g.fix(size - 8, 8, true);
}

/** Data bits in two-column strips, right to left, up then down, around the function modules. */
function placeData(g: Grid, codewords: readonly number[]): void {
  const { size } = g;
  let bit = 0;
  const total = codewords.length * 8;
  let row = size - 1;
  let step = -1;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (;;) {
      for (let k = 0; k < 2; k++) {
        if (g.isFixed(row, col - k)) continue;
        const on = bit < total && ((codewords[bit >> 3]! >>> (7 - (bit & 7))) & 1) === 1;
        g.set(row, col - k, on);
        bit++;
      }
      row += step;
      if (row < 0 || row >= size) {
        row -= step;
        step = -step;
        break;
      }
    }
  }
}

function applyMask(g: Grid, mask: number): void {
  const fn = MASKS[mask]!;
  for (let r = 0; r < g.size; r++)
    for (let c = 0; c < g.size; c++) if (!g.isFixed(r, c) && fn(r, c)) g.set(r, c, !g.get(r, c));
}

/** The standard penalty: runs of 5+, 2×2 blocks, finder-like 1:1:3:1:1 runs, and the dark share. */
export function penalty(g: { size: number; get: (r: number, c: number) => number }): number {
  const { size } = g;
  let points = 0;
  for (let i = 0; i < size; i++) {
    let runRow = 0;
    let runCol = 0;
    let lastRow = -1;
    let lastCol = -1;
    let bitsRow = 0;
    let bitsCol = 0;
    for (let j = 0; j < size; j++) {
      const a = g.get(i, j);
      const b = g.get(j, i);
      if (a === lastRow) runRow++;
      else {
        if (runRow >= 5) points += 3 + runRow - 5;
        lastRow = a;
        runRow = 1;
      }
      if (b === lastCol) runCol++;
      else {
        if (runCol >= 5) points += 3 + runCol - 5;
        lastCol = b;
        runCol = 1;
      }
      bitsRow = ((bitsRow << 1) & 0x7ff) | a;
      bitsCol = ((bitsCol << 1) & 0x7ff) | b;
      if (j >= 10 && (bitsRow === 0x5d0 || bitsRow === 0x05d)) points += 40;
      if (j >= 10 && (bitsCol === 0x5d0 || bitsCol === 0x05d)) points += 40;
    }
    if (runRow >= 5) points += 3 + runRow - 5;
    if (runCol >= 5) points += 3 + runCol - 5;
  }
  let darkCount = 0;
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      darkCount += g.get(r, c);
      if (r < size - 1 && c < size - 1) {
        const sum = g.get(r, c) + g.get(r, c + 1) + g.get(r + 1, c) + g.get(r + 1, c + 1);
        if (sum === 0 || sum === 4) points += 3;
      }
    }
  points += Math.abs(Math.ceil((darkCount * 100) / (size * size) / 5) - 10) * 10;
  return points;
}

/** Encodes `text` (UTF-8, byte mode) in the smallest version that holds it. `mask` forces a mask (0–7). */
export function qrEncode(text: string, opts: { ecl?: QrEcl; mask?: number } = {}): QrMatrix {
  const ecl = opts.ecl ?? "M";
  const bytes = new TextEncoder().encode(text);
  const version = pickVersion(bytes.length, ecl);
  const size = 17 + 4 * version;
  const g = createGrid(size);
  placeFunctionPatterns(g, version);
  placeFormat(g, ecl, 0); // reserves the format area before the data goes in
  placeData(g, finalCodewords(dataCodewords(bytes, version, ecl), version, ecl));
  let mask = opts.mask;
  if (mask === undefined || mask < 0 || mask > 7) {
    let best = Infinity;
    mask = 0;
    for (let m = 0; m < 8; m++) {
      placeFormat(g, ecl, m);
      applyMask(g, m);
      const p = penalty(g);
      applyMask(g, m);
      if (p < best) {
        best = p;
        mask = m;
      }
    }
  }
  applyMask(g, mask);
  placeFormat(g, ecl, mask);
  const modules = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => g.get(r, c) === 1),
  );
  return { version, ecl, mask, size, modules };
}

/** The symbol as an SVG: black modules on white, with the standard 4-module quiet zone. */
export function qrSvg(m: QrMatrix, margin = 4): string {
  const n = m.size + margin * 2;
  let d = "";
  for (let r = 0; r < m.size; r++) {
    const row = m.modules[r]!;
    for (let c = 0; c < m.size;) {
      if (!row[c]) {
        c++;
        continue;
      }
      let run = 1;
      while (c + run < m.size && row[c + run]) run++;
      d += `M${c + margin} ${r + margin}h${run}v1h-${run}z`;
      c += run;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="white"/><path d="${d}" fill="black"/></svg>`;
}
