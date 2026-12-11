import { FORMULARY } from "../clinical/formulary.ts";
import type { RxItem } from "../schemas/note.ts";

/**
 * P1 item keys (CH-14.R4.1): one prescription row → `generic|strength|form`, so a medicine written three ways is
 * one item, and a row that names a brand keeps it:
 *
 *   { generic: "Paracetamol", strength: "650 mg", form: "tablet" } → "paracetamol|650 mg|tablet"
 *   { drugSpoken: "PCM 650" }                                       → "paracetamol|650 mg|tablet"
 *   { drugSpoken: "Dolo 650" }                                      → "paracetamol|650 mg|tablet", brand "Dolo"
 *
 * Names match exactly (formulary names, aliases and brands, plus the brands in P1's price list), never by a fuzzy
 * guess: an unknown name keys as itself, with no generic (C1). The form is the row's, else the text's, else tablet
 * (or the formulary's form when the medicine has no tablet). The key is internal; what she sees stays as written.
 */

export type RxLike = Pick<RxItem, "drugSpoken" | "generic" | "brand" | "strength" | "form">;

export type ItemKey = {
  key: string;
  /** Canonical generic in lower case ("calcium carbonate + vitamin d3"); null when the name is unknown. */
  generic: string | null;
  /** "650 mg", "500 mg + 250 IU"; null when the row gives none. */
  strength: string | null;
  form: string;
  /** The brand the row names, as written but without its strength ("Dolo"); null for a generic row. */
  brand: string | null;
};

/** Brands in P1's price list that the formulary lacks (server/nearby/data/prices.json). */
const P1_BRANDS: readonly [string, string][] = [
  ["Eliquis", "apixaban"],
  ["Apigy", "apixaban"],
  ["Amlokind", "amlodipine"],
  ["Tramad", "tramadol"],
];

/** Generics in P1's price list that the formulary lacks. */
const P1_GENERICS = ["apixaban"];

/** Other names of one generic, after `cleanName`. */
const GENERIC_ALIASES: Record<string, string> = {
  acetaminophen: "paracetamol",
  "calcium + vitamin d3": "calcium carbonate + vitamin d3",
  "calcium + d3": "calcium carbonate + vitamin d3",
};

/** Words that name a salt, dropped from the end of a generic ("metformin hydrochloride" → "metformin"). */
const SALT_RE = /\s+(hydrochloride|hcl|besylate|besilate|sodium sesquihydrate|sodium)$/;

const FORM_WORDS: Record<string, string> = {
  tab: "tablet",
  tabs: "tablet",
  tablet: "tablet",
  tablets: "tablet",
  cap: "capsule",
  caps: "capsule",
  capsule: "capsule",
  capsules: "capsule",
  syp: "syrup",
  syrup: "syrup",
  susp: "suspension",
  suspension: "suspension",
  inj: "injection",
  injection: "injection",
  drop: "drops",
  drops: "drops",
  oint: "ointment",
  ointment: "ointment",
  cream: "cream",
  gel: "gel",
  inhaler: "inhaler",
  sachet: "sachet",
};

const UNITS: Record<string, string> = {
  mg: "mg",
  mcg: "mcg",
  µg: "mcg",
  ug: "mcg",
  g: "g",
  gm: "g",
  ml: "ml",
  iu: "IU",
  "%": "%",
};
const UNIT_RE = "(?:mg|mcg|µg|ug|gm|g|ml|iu|%)";
/** A strength in free text: "650", "2.5mg", "500mg/250IU", "500 mg + 250 IU". Not the 3 of "D3". */
const STRENGTH_RE = new RegExp(
  `(?<![a-z0-9.])\\d+(?:\\.\\d+)?\\s*${UNIT_RE}?(?:\\s*[/+]\\s*\\d+(?:\\.\\d+)?\\s*${UNIT_RE}?)*(?![a-z0-9])`,
  "i",
);

/** Lower case; "&", "and", "with" → "+"; vitamin spellings joined; other punctuation → space; salts dropped. */
export function cleanName(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, " + ")
    .replace(/\b(and|with|plus)\b/g, " + ")
    .replace(/[^a-z0-9+ ]+/g, " ")
    .replace(/\bvit\b/g, "vitamin")
    .replace(/\bcholecalciferol\b/g, "vitamin d3")
    .replace(/\bd\s+3\b/g, "d3")
    .replace(/\s*\+\s*/g, " + ")
    .replace(/\s+/g, " ")
    .replace(/^\+\s*|\s*\+$/g, "")
    .trim()
    .replace(SALT_RE, "");
}

/** A generic as P1 keys it: cleaned, then its alias ("Calcium with Vitamin D3" → "calcium carbonate + vitamin d3"). */
export function canonicalGeneric(text: string): string {
  const name = cleanName(parseText(text).name);
  return GENERIC_ALIASES[name] ?? name;
}

type NameHit = { generic: string; brand: string | null; defaultUnit: string; forms: readonly string[] };

const NAMES: Map<string, NameHit> = (() => {
  const m = new Map<string, NameHit>();
  const add = (name: string, hit: NameHit) => {
    const k = cleanName(name);
    if (k && !m.has(k)) m.set(k, hit);
  };
  for (const e of FORMULARY) {
    const generic = canonicalGeneric(e.generic);
    const base = { generic, defaultUnit: e.defaultUnit, forms: e.forms };
    add(e.generic, { ...base, brand: null });
    add(generic, { ...base, brand: null });
    for (const a of e.aliases) add(a, { ...base, brand: null });
    for (const b of e.brands) add(b, { ...base, brand: b });
  }
  for (const g of P1_GENERICS) add(g, { generic: g, brand: null, defaultUnit: "mg", forms: ["tablet"] });
  for (const [b, g] of P1_BRANDS) {
    const known = [...m.values()].find((x) => x.generic === g);
    add(b, {
      generic: g,
      brand: b,
      defaultUnit: known?.defaultUnit ?? "mg",
      forms: known?.forms ?? ["tablet"],
    });
  }
  return m;
})();

/** The name, strength and form in free text such as "Tab. Dolo 650 mg". */
function parseText(text: string): { name: string; strength: string | null; form: string | null } {
  const m = STRENGTH_RE.exec(text);
  const rest = m ? `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}` : text;
  let form: string | null = null;
  const words: string[] = [];
  for (const raw of rest.replace(/&/g, " + ").split(/\s+/)) {
    const w = raw.toLowerCase().replace(/^[^a-z0-9+]+|[^a-z0-9+]+$/g, "");
    if (!w) continue;
    const f = FORM_WORDS[w];
    if (f) form ??= f;
    else words.push(raw);
  }
  return { name: words.join(" "), strength: m ? m[0] : null, form };
}

/** A known medicine named by the whole text (after its strength and form words), else null. */
function lookup(text: string): NameHit | null {
  const name = cleanName(parseText(text).name);
  return NAMES.get(name) ?? NAMES.get(GENERIC_ALIASES[name] ?? "") ?? null;
}

/** "650" → "650 mg" (the default unit); "500mg/250IU" → "500 mg + 250 IU"; "2.50 MG" → "2.5 mg"; none → null. */
export function normaliseStrength(raw: string | null | undefined, defaultUnit = "mg"): string | null {
  if (!raw || !/\d/.test(raw)) return null;
  const parts = raw
    .toLowerCase()
    .split(/[/+]/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts
    .map((p, i) => {
      const m = new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*(${UNIT_RE})?$`).exec(p);
      if (!m) return p;
      const n = String(Number(m[1]));
      const unit = m[2] ? UNITS[m[2]] : i === 0 ? defaultUnit : null;
      return unit === "%" ? `${n}%` : unit ? `${n} ${unit}` : n;
    })
    .join(" + ");
}

/** A brand as written, without its strength and form words: "Dolo 650" → "Dolo", "Tab. Pan 40" → "Pan". */
export function cleanBrand(brand: string): string {
  return parseText(brand)
    .name.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .trim();
}

export function itemKey(rx: RxLike): ItemKey {
  const spoken = parseText(rx.drugSpoken);
  const spokenHit = lookup(rx.drugSpoken);
  const brandHit = rx.brand?.trim() ? lookup(rx.brand) : null;
  const generic = rx.generic?.trim()
    ? canonicalGeneric(rx.generic)
    : (brandHit?.generic ?? spokenHit?.generic ?? null);
  const hit = [brandHit, spokenHit].find((x) => x && x.generic === generic) ?? null;
  // The row's own brand; else a brand its words name, when that brand is this generic.
  const brand = rx.brand?.trim()
    ? cleanBrand(rx.brand) || rx.brand.trim()
    : spokenHit?.brand && spokenHit.generic === generic
      ? spokenHit.brand
      : null;
  const known = generic ? [...NAMES.values()].find((x) => x.generic === generic) : undefined;
  const unit = hit?.defaultUnit ?? known?.defaultUnit ?? "mg";
  const strength = normaliseStrength(
    rx.strength ?? spoken.strength ?? (rx.brand ? parseText(rx.brand).strength : null),
    unit,
  );
  const forms = hit?.forms ?? known?.forms ?? [];
  const form =
    rx.form ??
    spoken.form ??
    (rx.brand ? parseText(rx.brand).form : null) ??
    (forms.length && !forms.includes("tablet") ? forms[0]! : "tablet");
  const name = generic ?? cleanName(parseText(brand ?? rx.drugSpoken).name);
  return { key: `${name}|${strength ?? ""}|${form}`, generic, strength, form, brand };
}

export function splitKey(key: string): { generic: string; strength: string; form: string } {
  const [generic = "", strength = "", form = ""] = key.split("|");
  return { generic, strength, form };
}

/**
 * The priced product a row is stocked and priced as (CH-14 design, "Priced product"): the same key (exact), else,
 * when the row gives no strength or only the first part of a combination, the only listed strength of that generic
 * and form (not exact: a Jan Aushadhi Kendra never matches it, and the price says which strength it is for).
 */
export function resolveKey(item: ItemKey, priced: readonly string[]): { key: string; exact: boolean } | null {
  if (priced.includes(item.key)) return { key: item.key, exact: true };
  if (!item.generic) return null;
  const fits = priced.filter((k) => {
    const p = splitKey(k);
    if (p.generic !== item.generic || p.form !== item.form) return false;
    return item.strength === null || p.strength.startsWith(`${item.strength} + `);
  });
  return fits.length === 1 ? { key: fits[0]!, exact: false } : null;
}

/**
 * How she sees the medicine, as the doctor wrote it: "Paracetamol 650 mg", "Dolo 650 mg (Paracetamol)"; with the
 * row's form, "Dolo 650 mg tablet (Paracetamol)".
 */
export function itemName(rx: RxLike, item: ItemKey, form: string | null = null): string {
  const strength = item.strength ?? normaliseStrength(rx.strength);
  if (item.brand) {
    const generic = rx.generic?.trim() || item.generic;
    return `${[item.brand, strength, form].filter(Boolean).join(" ")}${generic ? ` (${generic})` : ""}`;
  }
  return [rx.generic?.trim() || parseText(rx.drugSpoken).name.trim() || rx.drugSpoken.trim(), strength, form]
    .filter(Boolean)
    .join(" ");
}
