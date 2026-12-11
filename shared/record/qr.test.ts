import { test } from "node:test";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import { qrEncode, qrSvg, type QrEcl } from "./qr.ts";

/** The `qrcode` package's symbol for the same text in byte mode, as rows of booleans. */
function reference(text: string, ecl: QrEcl, mask?: number) {
  const q = QRCode.create([{ data: new TextEncoder().encode(text), mode: "byte" }], {
    errorCorrectionLevel: ecl,
    ...(mask === undefined ? {} : { maskPattern: mask as 0 }),
  });
  const n = q.modules.size;
  const rows = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => q.modules.get(r, c) === 1),
  );
  return { version: q.version, mask: q.maskPattern, rows };
}

const SAMPLES = [
  "A",
  "http://localhost:8080/record/?t=Zx3_kP9qLm2Wv8Rt1Yb4Ha",
  "https://dictora-production.up.railway.app/record/?t=Zx3_kP9qLm2Wv8Rt1Yb4Ha",
  "https://a-much-longer-public-host-name.example.org/record/?t=Zx3_kP9qLm2Wv8Rt1Yb4Ha&from=qr-share-v1",
  "மீனாட்சி · 123456",
  "x".repeat(150), // version 8 at M, two block groups
  "y".repeat(210), // version 10 at M: a 16-bit count and version information
];

test("qr: the same symbol as the qrcode package, for every mask and level", () => {
  for (const text of SAMPLES)
    for (const ecl of ["L", "M", "Q", "H"] as const) {
      if (ecl !== "M" && text.length > 120) continue; // the long ones only fit at M and L
      for (let mask = 0; mask < 8; mask++) {
        const mine = qrEncode(text, { ecl, mask });
        const ref = reference(text, ecl, mask);
        assert.equal(mine.version, ref.version, `${text.slice(0, 20)} ${ecl} version`);
        assert.deepEqual(mine.modules, ref.rows, `${text.slice(0, 20)} ${ecl} mask ${mask}`);
      }
    }
});

test("qr: the mask is chosen by the same penalty rules", () => {
  for (const text of SAMPLES) {
    const mine = qrEncode(text);
    const ref = reference(text, "M");
    assert.equal(mine.mask, ref.mask, text.slice(0, 30));
    assert.deepEqual(mine.modules, ref.rows);
  }
});

test("qr: the smallest version that holds the text; too long throws", () => {
  assert.equal(qrEncode("x".repeat(14)).version, 1, "14 bytes fit version 1-M");
  assert.equal(qrEncode("x".repeat(15)).version, 2);
  assert.equal(qrEncode("x".repeat(62)).version, 4);
  assert.equal(qrEncode("x".repeat(63)).version, 5);
  assert.equal(qrEncode("x".repeat(213)).version, 10);
  assert.throws(() => qrEncode("x".repeat(214)), /don't fit/);
  const m = qrEncode("https://dictora.example/record/?t=Zx3_kP9qLm2Wv8Rt1Yb4Ha");
  assert.equal(m.size, 17 + 4 * m.version);
  assert.equal(m.modules.length, m.size);
});

test("qr: SVG with a quiet zone, one path, black on white", () => {
  const m = qrEncode("A", { mask: 0 });
  const svg = qrSvg(m);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 29 29"/);
  assert.match(svg, /<rect width="29" height="29" fill="white"\/>/);
  // The top-left finder's first row: 7 dark modules from (4, 4).
  assert.match(svg, /<path d="M4 4h7v1h-7z/);
  const dark = m.modules.flat().filter(Boolean).length;
  const drawn = [...svg.matchAll(/h(\d+)v1/g)].reduce((n, x) => n + Number(x[1]), 0);
  assert.equal(drawn, dark, "every dark module is drawn once");
});
