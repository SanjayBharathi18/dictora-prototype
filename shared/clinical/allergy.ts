import { jaroWinkler } from "./match.ts";

/**
 * Allergy check for one prescription row (BUG-068, BUG-069). Runs on every row, in the hospital list
 * or not, against the recorded allergies and the ones mentioned in today's conversation.
 */
export type AllergyHit = {
  allergen: string;
  reason: "name" | "class" | "similar";
  className?: string;
  mentionedToday: boolean;
};

type DrugClass = { name: string; allergy: RegExp; drug: RegExp; formulary?: string };

/** Allergy words on one side, drug names on the other. Paracetamol is not an NSAID here. */
const CLASSES: DrugClass[] = [
  {
    name: "penicillin",
    allergy: /penicillin|\bpcn\b|amoxi|augmentin|ampicillin/,
    drug: /cillin\b|amoxi|augmentin|clavul/,
    formulary: "penicillin",
  },
  {
    name: "cephalosporin",
    allergy: /cephalo|\bcef|\bceph/,
    drug: /\bcef|\bceph/,
    formulary: "cephalosporin",
  },
  {
    name: "sulfonamide",
    allergy: /sulfa|sulpha|septran|bactrim|cotrimox/,
    drug: /sulfa|sulpha|cotrimox|septran|bactrim/,
  },
  {
    name: "fluoroquinolone",
    allergy: /quinolone|floxacin/,
    drug: /floxacin/,
    formulary: "fluoroquinolone",
  },
  {
    name: "NSAID",
    allergy: /nsaid|ibuprofen|brufen|diclofenac|aspirin|painkiller/,
    drug: /ibuprofen|brufen|combiflam|diclofenac|voveran|aceclofenac|naproxen|aspirin|ketorolac|mefenamic|meftal|nimesulide/,
    formulary: "nsaid",
  },
];

const NEGATION = /^(no|none|nil|nahi|nahin|koi nahi|koi allergy nahi|nkda|nka|denies|not known|no known)\b/;

/** Mentioned allergies worth checking: no negations ("koi nahi", "none") and nothing under 3 letters. */
export function cleanMentioned(list: readonly string[]): string[] {
  return list.map((a) => a.trim()).filter((a) => a.length >= 3 && !NEGATION.test(a.toLowerCase()));
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const asWord = (cls: string) => new RegExp(`\\b${cls.replace(/_/g, " ")}s?\\b`);

function match(
  allergen: string,
  names: string[],
  drugClass: string | null,
): Omit<AllergyHit, "allergen" | "mentionedToday"> | null {
  const al = norm(allergen);
  if (al.length < 3) return null;
  if (names.some((n) => n.includes(al) || (n.length >= 4 && al.includes(n)))) return { reason: "name" };
  for (const c of CLASSES) {
    if (!c.allergy.test(al)) continue;
    if (names.some((n) => c.drug.test(n)) || (c.formulary && drugClass === c.formulary))
      return { reason: "class", className: c.name };
  }
  // Classes from the hospital list (macrolide, statin, ...) as whole words only: "arb" must not
  // match "carbamazepine".
  if (drugClass && (al === drugClass || asWord(drugClass).test(al)))
    return { reason: "class", className: drugClass.replace(/_/g, " ") };
  if (names.some((n) => jaroWinkler(al, n) >= 0.9)) return { reason: "similar" };
  return null;
}

export function allergyHit(
  drug: { generic: string | null; drugSpoken: string; drugClass: string | null },
  allergies: { recorded: readonly string[]; mentioned: readonly string[] },
): AllergyHit | null {
  const names = [...new Set([drug.generic, drug.drugSpoken].filter((n): n is string => !!n).map(norm))];
  if (!names.length) return null;
  const recorded = allergies.recorded.map((a) => a.trim()).filter(Boolean);
  for (const allergen of recorded) {
    const m = match(allergen, names, drug.drugClass);
    if (m) return { allergen, ...m, mentionedToday: false };
  }
  for (const allergen of cleanMentioned(allergies.mentioned)) {
    if (recorded.some((r) => norm(r) === norm(allergen))) continue;
    const m = match(allergen, names, drug.drugClass);
    if (m) return { allergen, ...m, mentionedToday: true };
  }
  return null;
}

export function allergyMessage(hit: AllergyHit, drugName: string): string {
  const who = hit.mentionedToday
    ? `Allergy to ${hit.allergen} mentioned today`
    : `Patient allergic to ${hit.allergen}`;
  const why =
    hit.reason === "class"
      ? `${drugName} is ${hit.className ? `a ${hit.className}` : "related"}`
      : hit.reason === "similar"
        ? `${drugName} looks similar — check`
        : `${drugName} matches`;
  return `${who} (${why})`;
}
