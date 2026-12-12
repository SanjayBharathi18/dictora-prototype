/**
 * Test names, normalised (CH-10.R4.3): an ordered "HbA1c" and a report line "Glycated haemoglobin (HbA1c)"
 * have the same key, so the later result closes the pending-test loop. Imaging keys carry the body part:
 * "X-ray of both knees" and "X-ray both knees AP and lateral" are `xray:knee`; a chest X-ray is not. Pure.
 */

type Rule = { key: string; re: RegExp };

/** Named tests, most specific first: "glycated haemoglobin" must win over "haemoglobin". */
const TESTS: readonly Rule[] = [
  { key: "hba1c", re: /\bhb\s*a1c\b|\ba1c\b|\bglyc(?:ated|osylated)\s+ha?emoglobin\b/ },
  { key: "lipid", re: /\blipid(?:\s+(?:profile|panel))?\b|\bcholesterol\b|\btriglycerides?\b/ },
  { key: "cbc", re: /\bcbc\b|\bcomplete\s+blood\s+(?:count|picture)\b|\bha?emogram\b/ },
  { key: "fbs", re: /\bfbs\b|\bfasting\s+(?:blood\s+|plasma\s+)?(?:sugar|glucose)\b/ },
  { key: "ppbs", re: /\bpp\s*bs\b|\bpost\s*-?\s*prandial\s+(?:blood\s+)?(?:sugar|glucose)\b/ },
  { key: "rbs", re: /\brbs\b|\brandom\s+(?:blood\s+)?(?:sugar|glucose)\b/ },
  { key: "rft", re: /\b(?:rft|kft)\b|\b(?:renal|kidney)\s+function\b/ },
  { key: "creatinine", re: /\bcreatinine\b/ },
  { key: "lft", re: /\blft\b|\bliver\s+function\b/ },
  { key: "thyroid", re: /\btsh\b|\bthyroid\s+(?:profile|function|panel)\b|\bt3\b.*\bt4\b/ },
  { key: "urine", re: /\burine\s+(?:routine|r\s*\/\s*m|analysis|examination|test)\b|\burinalysis\b/ },
  { key: "electrolytes", re: /\b(?:serum\s+)?electrolytes\b/ },
  { key: "uric_acid", re: /\buric\s+acid\b/ },
  { key: "vitamin_d", re: /\bvit(?:amin)?\.?\s*d3?\b|\b25\s*-?\s*oh\b/ },
  { key: "vitamin_b12", re: /\bvit(?:amin)?\.?\s*b\s*12\b/ },
  { key: "esr", re: /\besr\b/ },
  { key: "crp", re: /\bcrp\b|\bc\s*-?\s*reactive\s+protein\b/ },
  { key: "ecg", re: /\b(?:ecg|ekg)\b|\belectrocardiogra/ },
  { key: "echo", re: /\b(?:2d\s*)?echo(?:cardiogra\w*)?\b/ },
  { key: "hb", re: /\bhb\b|\bha?emoglobin\b/ },
];

const MODALITIES: readonly Rule[] = [
  { key: "xray", re: /\bx\s*-?\s*rays?\b|\bradiograph|\bskiagram|\bcxr\b/ },
  { key: "mri", re: /\bmri\b|\bmagnetic\s+resonance\b/ },
  { key: "ct", re: /\bct\b|\bcat\s+scan\b|\bcomputed\s+tomograph/ },
  { key: "usg", re: /\busg\b|\bultra\s*-?\s*sound\b|\bsonograph/ },
];

const PARTS: readonly Rule[] = [
  { key: "knee", re: /\bknees?\b/ },
  { key: "hip", re: /\bhips?\b/ },
  { key: "chest", re: /\bchest\b|\bcxr\b|\blungs?\b/ },
  { key: "spine", re: /\bspine\b|\blumb[ao]|\bcervical\b|\bdorsal\b|\bl\s*s\s+spine\b/ },
  { key: "shoulder", re: /\bshoulders?\b/ },
  { key: "ankle", re: /\bankles?\b/ },
  { key: "wrist", re: /\bwrists?\b|\bhands?\b/ },
  { key: "foot", re: /\bfoot\b|\bfeet\b/ },
  { key: "pelvis", re: /\bpelvi[cs]\b/ },
  { key: "abdomen", re: /\babdom[ei]n|\babdominal\b|\bkub\b/ },
  { key: "head", re: /\bhead\b|\bbrain\b|\bskull\b/ },
  { key: "neck", re: /\bneck\b|\bthyroid\s+gland\b/ },
];

const clean = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^a-z0-9/\s-]+/g, " ")
    .replace(/\s+/g, " ");

/** Imaging keys in a text: the modality with each body part named, e.g. `xray:knee`. */
function imagingKeys(text: string): string[] {
  const modalities = MODALITIES.filter((m) => m.re.test(text)).map((m) => m.key);
  if (!modalities.length) return [];
  const parts = PARTS.filter((p) => p.re.test(text)).map((p) => p.key);
  return modalities.flatMap((m) => (parts.length ? parts.map((p) => `${m}:${p}`) : [m]));
}

/** Every test key named in a text (a findings note, a report title, a result line), most specific first. */
export function testKeysIn(text: string): string[] {
  const t = clean(text);
  const keys = imagingKeys(t);
  let rest = t;
  for (const rule of TESTS) {
    const re = new RegExp(rule.re.source, "g");
    if (re.test(rest)) {
      keys.push(rule.key);
      rest = rest.replace(re, " "); // "glycated haemoglobin" is HbA1c, not also Hb
    }
  }
  return [...new Set(keys)];
}

/** The key of one test name ("HbA1c", "X-ray of both knees (standing)"), or null when it isn't a known test. */
export function testKey(name: string): string | null {
  return testKeysIn(name)[0] ?? null;
}

/** True when a later text names the same test as an order: by key, else by the order's own words. */
export function sameTest(orderName: string, laterText: string): boolean {
  const key = testKey(orderName);
  if (key) return testKeysIn(laterText).includes(key);
  const order = clean(orderName).trim();
  return order.length >= 4 && clean(laterText).includes(order);
}
