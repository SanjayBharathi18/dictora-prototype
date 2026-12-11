import { test } from "node:test";
import assert from "node:assert/strict";
import { demoInStock, fnv1a } from "./demo-stock.ts";

test("fnv1a: the standard 32-bit test vectors", () => {
  assert.equal(fnv1a(""), 0x811c9dc5);
  assert.equal(fnv1a("a"), 0xe40c292c);
  assert.equal(fnv1a("foobar"), 0xbf9cf968);
});

const KEYS = [
  "paracetamol|650 mg|tablet",
  "pantoprazole|40 mg|tablet",
  "metformin|500 mg|tablet",
  "amlodipine|5 mg|tablet",
  "apixaban|2.5 mg|tablet",
  "calcium carbonate + vitamin d3|500 mg + 250 IU|tablet",
  "tramadol|50 mg|tablet",
  "ondansetron|4 mg|tablet",
];

test("CH-14.R2.2: demo stock is deterministic and about 75% in stock", () => {
  assert.equal(demoInStock("osm-node-1", KEYS[0]!), demoInStock("osm-node-1", KEYS[0]!));
  let yes = 0;
  let all = 0;
  for (let i = 0; i < 1000; i++)
    for (const k of KEYS) {
      all++;
      if (demoInStock(`osm-node-${1_000_000 + i * 7919}`, k)) yes++;
    }
  const rate = yes / all;
  assert.ok(rate > 0.72 && rate < 0.78, `rate ${rate}`);
});

test("demo stock: another salt gives other stock", () => {
  const pairs = KEYS.flatMap((k) => [1, 2, 3, 4, 5].map((i) => [`p-${i}`, k] as const));
  assert.ok(pairs.some(([p, k]) => demoInStock(p, k) !== demoInStock(p, k, "another-salt")));
});
