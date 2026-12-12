import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalGeneric,
  cleanBrand,
  itemKey,
  itemName,
  normaliseStrength,
  resolveKey,
  splitKey,
  type RxLike,
} from "./item-key.ts";
import { MEENAKSHI_VISITS } from "../demo/meenakshi.ts";

const row = (o: Partial<RxLike>): RxLike => ({
  drugSpoken: "",
  generic: null,
  brand: null,
  strength: null,
  form: null,
  ...o,
});

test("CH-14.R4.1: 'Paracetamol 650', 'PCM 650' and 'Dolo 650' are one item; the brand is kept", () => {
  const plain = itemKey(row({ drugSpoken: "Paracetamol 650" }));
  const pcm = itemKey(row({ drugSpoken: "PCM 650" }));
  const dolo = itemKey(row({ drugSpoken: "Dolo 650" }));
  const confirmed = itemKey(
    row({ drugSpoken: "Paracetamol", generic: "Paracetamol", strength: "650 mg", form: "tablet" }),
  );
  for (const k of [plain, pcm, dolo, confirmed]) assert.equal(k.key, "paracetamol|650 mg|tablet");
  assert.deepEqual([plain.brand, pcm.brand, dolo.brand, confirmed.brand], [null, null, "Dolo", null]);
  assert.equal(dolo.generic, "paracetamol");
});

test("item key: brands as the parsers write them, and brands only P1's price list has", () => {
  // The live pipeline may keep the whole spoken name as the brand (enrich.ts).
  const llm = itemKey(
    row({
      drugSpoken: "Dolo 650",
      generic: "Paracetamol",
      brand: "Dolo 650",
      strength: "650 mg",
      form: "tablet",
    }),
  );
  assert.deepEqual([llm.key, llm.brand], ["paracetamol|650 mg|tablet", "Dolo"]);
  const pan = itemKey(
    row({ drugSpoken: "Pan 40", generic: "Pantoprazole", brand: "Pan", strength: "40 mg" }),
  );
  assert.deepEqual([pan.key, pan.brand], ["pantoprazole|40 mg|tablet", "Pan"]);
  // A brand named in the words of a row that has its generic.
  const glyco = itemKey(row({ drugSpoken: "Glycomet 500", generic: "Metformin", strength: "500 mg" }));
  assert.deepEqual([glyco.key, glyco.brand], ["metformin|500 mg|tablet", "Glycomet"]);
  const eliquis = itemKey(row({ drugSpoken: "Tab. Eliquis 2.5mg" }));
  assert.deepEqual([eliquis.key, eliquis.brand], ["apixaban|2.5 mg|tablet", "Eliquis"]);
  assert.equal(itemKey(row({ drugSpoken: "Amlokind 5" })).key, "amlodipine|5 mg|tablet");
  assert.equal(itemKey(row({ drugSpoken: "Tramad 50" })).key, "tramadol|50 mg|tablet");
});

test("item key: an unknown name keys as itself, never as a near guess (C1)", () => {
  // "Zerodol" is a formulary brand (aceclofenac); "Zerodol-P" is another product.
  const z = itemKey(row({ drugSpoken: "Zerodol-P 100" }));
  assert.deepEqual([z.key, z.generic, z.brand], ["zerodol p|100 mg|tablet", null, null]);
  const zb = itemKey(row({ drugSpoken: "Zerodol-P", brand: "Zerodol-P", strength: "100 mg" }));
  assert.deepEqual([zb.key, zb.generic, zb.brand], ["zerodol p|100 mg|tablet", null, "Zerodol-P"]);
  const apixaban = itemKey(row({ drugSpoken: "Apixaban", generic: "Apixaban", strength: "2.5 mg" }));
  assert.equal(apixaban.key, "apixaban|2.5 mg|tablet");
});

test("item key: salts, combinations and spellings of calcium with vitamin D3", () => {
  assert.equal(
    itemKey(row({ drugSpoken: "Metformin", generic: "Metformin Hydrochloride", strength: "500" })).key,
    "metformin|500 mg|tablet",
  );
  assert.equal(canonicalGeneric("Pantoprazole Sodium"), "pantoprazole");
  for (const g of [
    "Calcium + Vitamin D3",
    "Calcium with Vitamin D3",
    "Calcium carbonate and cholecalciferol",
    "Calcium & Vit D3",
    "calcium carbonate + vitamin D3",
  ])
    assert.equal(canonicalGeneric(g), "calcium carbonate + vitamin d3", g);
  const cal = itemKey(
    row({ drugSpoken: "Calcium + Vitamin D3", generic: "Calcium + Vitamin D3", form: "tablet" }),
  );
  assert.equal(cal.key, "calcium carbonate + vitamin d3||tablet", "no strength: the 3 of D3 is not one");
  const shelcal = itemKey(row({ drugSpoken: "Shelcal 500" }));
  assert.deepEqual(
    [shelcal.generic, shelcal.brand, shelcal.strength],
    ["calcium carbonate + vitamin d3", "Shelcal", "500 mg"],
  );
  const combo = itemKey(row({ drugSpoken: "Calcium carbonate + Vitamin D3 500mg/250IU" }));
  assert.equal(combo.key, "calcium carbonate + vitamin d3|500 mg + 250 IU|tablet");
});

test("item key: the form is the row's, else the text's, else tablet or the formulary's only kind", () => {
  assert.equal(itemKey(row({ drugSpoken: "Syp Paracetamol 250" })).key, "paracetamol|250 mg|syrup");
  assert.equal(itemKey(row({ drugSpoken: "Paracetamol 650", form: "tablet" })).form, "tablet");
  assert.equal(
    itemKey(row({ drugSpoken: "Amoxicillin", generic: "Amoxicillin", strength: "500 mg" })).key,
    "amoxicillin|500 mg|capsule",
  );
  assert.equal(itemKey(row({ drugSpoken: "Tramadol 50 caps" })).key, "tramadol|50 mg|capsule");
});

test("normaliseStrength", () => {
  assert.equal(normaliseStrength("650"), "650 mg");
  assert.equal(normaliseStrength("650MG"), "650 mg");
  assert.equal(normaliseStrength("2.50 mg"), "2.5 mg");
  assert.equal(normaliseStrength("500mg/250IU"), "500 mg + 250 IU");
  assert.equal(normaliseStrength("500 mg + 250 IU"), "500 mg + 250 IU");
  assert.equal(normaliseStrength("5 mcg"), "5 mcg");
  assert.equal(normaliseStrength("10 ml", "ml"), "10 ml");
  assert.equal(normaliseStrength("1%"), "1%");
  assert.equal(normaliseStrength("4", "ml"), "4 ml");
  assert.equal(normaliseStrength(null), null);
  assert.equal(normaliseStrength("as directed"), null);
});

test("cleanBrand and splitKey", () => {
  assert.equal(cleanBrand("Dolo 650"), "Dolo");
  assert.equal(cleanBrand("Tab. Pan 40"), "Pan");
  assert.equal(cleanBrand("DOLO-650"), "DOLO");
  assert.deepEqual(splitKey("paracetamol|650 mg|tablet"), {
    generic: "paracetamol",
    strength: "650 mg",
    form: "tablet",
  });
});

const PRICED = [
  "paracetamol|650 mg|tablet",
  "amlodipine|5 mg|tablet",
  "calcium carbonate + vitamin d3|500 mg + 250 IU|tablet",
  "metformin|500 mg|tablet",
  "metformin|1000 mg|tablet",
];

test("resolveKey: exact, else the only listed strength when the row gives none or a first part", () => {
  const exact = itemKey(row({ drugSpoken: "PCM 650" }));
  assert.deepEqual(resolveKey(exact, PRICED), { key: "paracetamol|650 mg|tablet", exact: true });
  const noStrength = itemKey(row({ drugSpoken: "Calcium + Vitamin D3", generic: "Calcium + Vitamin D3" }));
  assert.deepEqual(resolveKey(noStrength, PRICED), {
    key: "calcium carbonate + vitamin d3|500 mg + 250 IU|tablet",
    exact: false,
  });
  const firstPart = itemKey(row({ drugSpoken: "Shelcal 500" }));
  assert.equal(resolveKey(firstPart, PRICED)?.exact, false);
  // Two listed strengths and none written: no guess.
  assert.equal(resolveKey(itemKey(row({ drugSpoken: "Metformin", generic: "Metformin" })), PRICED), null);
  assert.equal(resolveKey(itemKey(row({ drugSpoken: "Paracetamol 500" })), PRICED), null);
  assert.equal(resolveKey(itemKey(row({ drugSpoken: "Syp Paracetamol 650" })), PRICED), null);
  assert.equal(resolveKey(itemKey(row({ drugSpoken: "Zerodol-P 100" })), PRICED), null);
});

test("itemName: as the doctor wrote it", () => {
  const show = (r: RxLike) => itemName(r, itemKey(r));
  assert.equal(
    show(row({ drugSpoken: "Paracetamol", generic: "Paracetamol", strength: "650 mg" })),
    "Paracetamol 650 mg",
  );
  assert.equal(show(row({ drugSpoken: "PCM 650" })), "PCM 650 mg");
  assert.equal(
    show(row({ drugSpoken: "Dolo 650", generic: "Paracetamol", brand: "Dolo", strength: "650 mg" })),
    "Dolo 650 mg (Paracetamol)",
  );
});

test("her GP prescription keys as the price list does", () => {
  const v3 = MEENAKSHI_VISITS.find((v) => v.id === "v-meenakshi-3")!;
  assert.deepEqual(
    v3.note.plan.rx.map((r) => itemKey(r).key),
    ["metformin|500 mg|tablet", "amlodipine|5 mg|tablet", "paracetamol|650 mg|tablet"],
  );
});
