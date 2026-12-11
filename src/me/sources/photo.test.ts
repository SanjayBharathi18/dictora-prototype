import { test } from "node:test";
import assert from "node:assert/strict";
import { bytesToBase64, fitWithin, isPdf } from "./photo.ts";

test("a photo's longer side is at most 1600 px, never enlarged", () => {
  assert.deepEqual(fitWithin(4000, 3000), { w: 1600, h: 1200 });
  assert.deepEqual(fitWithin(3000, 4000), { w: 1200, h: 1600 });
  assert.deepEqual(fitWithin(1200, 900), { w: 1200, h: 900 });
  assert.deepEqual(fitWithin(1601, 1), { w: 1600, h: 1 });
  assert.deepEqual(fitWithin(0, 0), { w: 1, h: 1 });
});

test("bytes become base64 the server can read, also for files larger than one slice", () => {
  const small = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  assert.equal(bytesToBase64(small), Buffer.from(small).toString("base64"));
  const big = new Uint8Array(200_000).map((_, i) => (i * 31) % 256);
  assert.equal(bytesToBase64(big), Buffer.from(big).toString("base64"));
  assert.equal(bytesToBase64(new Uint8Array()), "");
});

test("a PDF is known by its type or its name", () => {
  assert.equal(isPdf({ type: "application/pdf", name: "x" }), true);
  assert.equal(isPdf({ type: "", name: "Report.PDF" }), true);
  assert.equal(isPdf({ type: "image/jpeg", name: "IMG_1.jpg" }), false);
});
