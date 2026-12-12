import { findDrugs } from "../clinical/match.ts";
import { normalizeForRules, phraseRe, phraseSource } from "./phrases.ts";
import {
  BRANDS,
  CLASSES,
  DRUG_CLASS_IDS,
  SCRIPT_NAMES,
  TABLET_NATIVE,
  TABLET_ROMAN,
  TAKE_NATIVE,
  TAKE_ROMAN,
  type ClassDef,
  type DrugClassId,
} from "./drug-classes-data.ts";

/**
 * Medicine words in her question (CH-12.R3.2): the classes people say instead of names ("blood thinner",
 * "BP tablet", "இரத்தம் உறைதல் மாத்திரை", "dard ki goli"), and names, typed or in an Indian script
 * ("அபிக்சபான்", "डोलो"). The templates use them to pick her prescription rows; the forward uses them to
 * find the visit a question is about. Pure functions.
 */

export type MedicineTerms = {
  /** Classes named ("blood thinner"). */
  classes: DrugClassId[];
  /** Generic names named, lower case ("apixaban", "paracetamol"). */
  names: string[];
};

const r = String.raw;

const anyOf = (roman: string[], native: string[]) =>
  `(?:(?<![a-z])(?:${roman.join("|")})(?![a-z])|${native.join("|")})`;
const TAB = anyOf(TABLET_ROMAN, TABLET_NATIVE);
const TAKE = anyOf(TAKE_ROMAN, TAKE_NATIVE);

/**
 * A key word with a tablet word near it (up to two words between, either order: "BP tablet", "tablet for
 * BP", "dard ki goli"), or "take" right by it (one word between: "take my BP", "BP leni hai").
 */
const nearTablet = (keys: ClassDef["keys"]): RegExp | null => {
  if (!keys.roman.length && !keys.native.length) return null;
  const key = phraseSource(keys.roman, keys.native);
  const gap2 = r`\S*(?:\s+\S+){0,2}?\s*`;
  const gap1 = r`\S*(?:\s+\S+)?\s*`;
  const src = [
    `(?:${key})${gap2}${TAB}`,
    `${TAB}${gap2}(?:${key})`,
    `(?:${key})${gap1}${TAKE}`,
    `${TAKE}${gap1}(?:${key})`,
  ].join("|");
  return new RegExp(src.normalize("NFKC"), "u");
};

const CLASS_RULES = DRUG_CLASS_IDS.map((id) => ({
  id,
  names: phraseRe(CLASSES[id].names.roman, CLASSES[id].names.native),
  near: nearTablet(CLASSES[id].keys),
}));

const MEMBER_NAMES = [...new Set(DRUG_CLASS_IDS.flatMap((id) => CLASSES[id].members))];
const ROMAN_NAMES: [string, RegExp][] = [
  ...MEMBER_NAMES.map((n): [string, RegExp] => [n, phraseRe([n.replace(/ /g, r`\s*`) + "(?![a-z])"])]),
  ...Object.entries(BRANDS).map(([b, n]): [string, RegExp] => [n, phraseRe([b + "(?![a-z])"])]),
];
const SCRIPT_RULES: [string, RegExp][] = Object.entries(SCRIPT_NAMES).map(([n, words]) => [
  n,
  phraseRe([], words.map(normalizeForRules)),
]);

/** The classes a question names, in any language. */
export function classesIn(text: string): DrugClassId[] {
  const t = normalizeForRules(text);
  if (!t) return [];
  return CLASS_RULES.filter((c) => c.names.test(t) || (c.near?.test(t) ?? false)).map((c) => c.id);
}

/** Generic names a question names: formulary names and brands, other known names, names in Indian scripts. */
export function namesIn(text: string): string[] {
  const t = normalizeForRules(text);
  if (!t) return [];
  const found = new Set<string>();
  // Exact formulary hits only: the fuzzy fallback reads "pain" as the brand "Pan".
  for (const h of findDrugs(t)) if (h.score === 1) found.add(h.entry.generic.toLowerCase());
  for (const [n, re] of ROMAN_NAMES) if (re.test(t)) found.add(n);
  for (const [n, re] of SCRIPT_RULES) if (re.test(t)) found.add(n);
  return [...found];
}

export function medicineTerms(text: string): MedicineTerms {
  return { classes: classesIn(text), names: namesIn(text) };
}

export const hasMedicine = (terms: MedicineTerms): boolean =>
  terms.classes.length > 0 || terms.names.length > 0;

/** The class a medicine belongs to, from any of its names ("Apixaban 2.5", "Dolo 650"). */
export function classOf(name: string): DrugClassId | null {
  const hay = [name.toLowerCase(), ...namesIn(name)].join(" | ");
  return DRUG_CLASS_IDS.find((id) => CLASSES[id].members.some((m) => hay.includes(m))) ?? null;
}

/** Does a prescription row (any of its names) match what she asked about, by name or by class? */
export function rxMatches(
  rx: { generic?: string | null; drugSpoken?: string | null; brand?: string | null },
  terms: MedicineTerms,
): boolean {
  const own = [rx.generic, rx.drugSpoken, rx.brand].filter((s): s is string => !!s);
  if (!own.length || !hasMedicine(terms)) return false;
  const hay = [...own.map((s) => s.toLowerCase()), ...own.flatMap(namesIn)].join(" | ");
  if (terms.names.some((n) => hay.includes(n))) return true;
  return terms.classes.some((c) => CLASSES[c].members.some((m) => hay.includes(m)));
}
