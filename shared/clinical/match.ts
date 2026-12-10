import { FORMULARY, LASA_PAIRS, type FormularyEntry } from "./formulary.ts";
import { normalizeNumbers } from "../parse/numbers.ts";

export function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatch = new Array<boolean>(a.length).fill(false);
  const bMatch = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - range);
    const hi = Math.min(i + range + 1, b.length);
    for (let j = lo; j < hi; j++) {
      if (bMatch[j] || a[i] !== b[j]) continue;
      aMatch[i] = bMatch[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;
  let k = 0;
  let transpositions = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatch[i]) continue;
    while (!bMatch[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }
  const m = matches;
  const jaro = (m / a.length + m / b.length + (m - transpositions / 2) / m) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, a.length, b.length); i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

type Name = { entry: FormularyEntry; name: string; norm: string; isBrand: boolean };

const NAMES: Name[] = FORMULARY.flatMap((entry) => [
  { entry, name: entry.generic, norm: normalizeName(entry.generic), isBrand: false },
  ...entry.brands.map((b) => ({ entry, name: b, norm: normalizeName(b), isBrand: true })),
  ...entry.aliases.map((a) => ({ entry, name: entry.generic, norm: normalizeName(a), isBrand: false })),
]).sort((x, y) => y.norm.length - x.norm.length);

export type DrugHit = {
  entry: FormularyEntry;
  matchedName: string;
  isBrand: boolean;
  start: number;
  end: number;
  score: number;
};

const FORM_WORDS =
  /^(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syp|syrup|susp|suspension|inj|injection|drops?|oint|ointment|cream|gel|inhaler|sachet|gargles?|mouthwash)$/;

// BUG-078: brands this short are everyday words too ("pan", "O2"), so they need a form word,
// a strength or a dose word within 3 words. Form words as in rx-line FORM_WORD_RE: "gargle" is
// left out ("garam pani se gargle karo").
const SHORT_BRAND = 3;
const FORM_OR_DOSE_WORD =
  /^(tab|tabs|tablets?|cap|caps|capsules?|syp|syrup|susp|suspension|inj|injection|drops?|oint|ointment|cream|gel|inhaler|sachets?|goli|ml|puffs?|tsp|teaspoons?)$/;
// Dosing abbreviations only a prescription uses ("Mox BD 5 days"), counted after the name. SOS and
// stat are left out ("O2 SOS" is oxygen), and so are "roz" and "daily" ("pan roz mat khao").
const DOSING_ABBREV = /^(od|bd|bid|tds|tid|qid|qds|hs)$/;
const STRENGTH_WORD = /^\d+(\.\d+)?(mg|mcg|g|gm|iu)?$/;
const NOT_A_STRENGTH_UNIT =
  /^(l|lpm|l\/min|litres?|liters?|min|mins|minutes?|hours?|hrs?|days?|din|weeks?|hafte|months?|mahine|years?|saal|times|baar|%|percent|kg|by)$/;
// BUG-078: phrases in which "O2" or "pan" is not a medicine.
const STOP_PHRASES =
  /\bo2\b.{0,20}?\b(lit(re|er)s?|l ?\/ ?min|l per min|lpm|mask|cannula|prongs?|sat|saturation)\b|\bpan masala\b|\bpan (parag|bahar)\b/g;

function contextWords(text: string): string[] {
  return text
    .split(/[\s,;:()-]+/)
    .map((w) => w.replace(/\.+$/, ""))
    .filter(Boolean);
}

function hasDoseContext(lower: string, start: number, end: number): boolean {
  const before = contextWords(lower.slice(0, start)).slice(-3);
  const after = contextWords(normalizeNumbers(lower.slice(end))).slice(0, 4);
  if ([...before, ...after.slice(0, 3)].some((w) => FORM_OR_DOSE_WORD.test(w))) return true;
  if (after.slice(0, 3).some((w) => DOSING_ABBREV.test(w))) return true;
  // A strength comes after the name ("Pan 40"), and is not a count of litres, minutes or days.
  return after
    .slice(0, 3)
    .some((w, i) => STRENGTH_WORD.test(w) && !NOT_A_STRENGTH_UNIT.test(after[i + 1] ?? ""));
}

export function findDrugs(text: string): DrugHit[] {
  const lower = text.toLowerCase();
  const hits: DrugHit[] = [];
  const taken = new Array<boolean>(lower.length).fill(false);
  const stops = [...lower.matchAll(STOP_PHRASES)].map((m) => [m.index, m.index + m[0].length] as const);
  const counts = (n: Name, start: number, end: number) =>
    !stops.some(([s, e]) => start >= s && end <= e) &&
    (!n.isBrand || n.norm.length > SHORT_BRAND || hasDoseContext(lower, start, end));
  for (const n of NAMES) {
    const re = new RegExp(`(?<![a-z])${escapeRe(n.norm).replace(/ /g, "[\\s-]+")}(?![a-z])`, "g");
    for (const m of lower.matchAll(re)) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.slice(start, end).some(Boolean) || !counts(n, start, end)) continue;
      for (let i = start; i < end; i++) taken[i] = true;
      hits.push({ entry: n.entry, matchedName: n.name, isBrand: n.isBrand, start, end, score: 1 });
    }
  }
  if (!hits.length) {
    const words = [...lower.matchAll(/[a-z][a-z-]{3,}/g)];
    for (const w of words) {
      if (FORM_WORDS.test(w[0])) continue;
      const best = bestFuzzy(w[0]);
      if (best && best.score >= 0.9 && counts(best, w.index, w.index + w[0].length)) {
        hits.push({
          entry: best.entry,
          matchedName: best.name,
          isBrand: best.isBrand,
          start: w.index,
          end: w.index + w[0].length,
          score: best.score,
        });
      }
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

export function bestFuzzy(
  word: string,
): (Name & { score: number; runnerUp: Name | null; runnerScore: number }) | null {
  const w = normalizeName(word);
  let best: Name | null = null;
  let bestScore = 0;
  let runner: Name | null = null;
  let runnerScore = 0;
  for (const n of NAMES) {
    if (n.norm.includes(" ")) continue;
    const s = jaroWinkler(w, n.norm);
    if (s > bestScore) {
      if (best && best.entry.id !== n.entry.id) {
        runner = best;
        runnerScore = bestScore;
      }
      best = n;
      bestScore = s;
    } else if (s > runnerScore && best && n.entry.id !== best.entry.id) {
      runner = n;
      runnerScore = s;
    }
  }
  return best ? { ...best, score: bestScore, runnerUp: runner, runnerScore } : null;
}

export function matchDrugName(
  spoken: string,
): { entry: FormularyEntry; isBrand: boolean; score: number } | null {
  const hits = findDrugs(spoken);
  if (hits[0]) return { entry: hits[0].entry, isBrand: hits[0].isBrand, score: hits[0].score };
  const cleaned = normalizeName(spoken)
    .split(" ")
    .filter((w) => !FORM_WORDS.test(w) && !/^\d/.test(w))
    .join(" ");
  if (!cleaned) return null;
  const best = bestFuzzy(cleaned);
  if (best && best.score >= 0.88) return { entry: best.entry, isBrand: best.isBrand, score: best.score };
  return null;
}

export function soundAlikeOf(generic: string): string[] {
  const g = generic.toLowerCase();
  const out: string[] = [];
  for (const [a, b] of LASA_PAIRS) {
    if (a.toLowerCase() === g) out.push(b);
    if (b.toLowerCase() === g) out.push(a);
  }
  return out;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
