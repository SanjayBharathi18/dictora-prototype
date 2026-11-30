import { FORMULARY, LASA_PAIRS, type FormularyEntry } from "./formulary.ts";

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

export function findDrugs(text: string): DrugHit[] {
  const lower = text.toLowerCase();
  const hits: DrugHit[] = [];
  const taken = new Array<boolean>(lower.length).fill(false);
  for (const n of NAMES) {
    const re = new RegExp(`(?<![a-z])${escapeRe(n.norm).replace(/ /g, "[\\s-]+")}(?![a-z])`, "g");
    for (const m of lower.matchAll(re)) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.slice(start, end).some(Boolean)) continue;
      for (let i = start; i < end; i++) taken[i] = true;
      hits.push({ entry: n.entry, matchedName: n.name, isBrand: n.isBrand, start, end, score: 1 });
    }
  }
  if (!hits.length) {
    const words = [...lower.matchAll(/[a-z][a-z-]{3,}/g)];
    for (const w of words) {
      if (FORM_WORDS.test(w[0])) continue;
      const best = bestFuzzy(w[0]);
      if (best && best.score >= 0.9) {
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
