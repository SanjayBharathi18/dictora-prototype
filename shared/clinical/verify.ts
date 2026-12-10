import { asciiDigits, normalizeNumbers } from "../parse/numbers.ts";
import { parseTranscriptLines } from "../parse/qa-rules.ts";
import type { LlmFindings, LlmRx } from "../schemas/llm.ts";
import type { DurationUnit } from "../schemas/note.ts";

/*
 * The grounding guard: an AI item is kept only if its `sourceText` was said (BUG-066), and its
 * numbers only if they were said (BUG-067). Pure functions; the server applies them in
 * server/ai/stage-runner.ts `ground()`.
 */

type Vitals = LlmFindings["vitals"];

// ---------------------------------------------------------------- normalising

/** NFKC, no format characters, ASCII digits: one spelling for the same written words. */
function canonical(text: string): string {
  // Format characters (ZWJ/ZWNJ in Indic conjuncts, soft hyphens) are invisible. Removed, so a
  // quote matches with or without them instead of splitting a word in two.
  return asciiDigits(text.normalize("NFKC").replace(/\p{Cf}/gu, ""));
}

/** normalizeNumbers() clause by clause: on a whole sentence it reads "point two, one forty" as 100.21. */
function wordsToDigits(text: string): string {
  return text
    .split(/[,;:!?\n]|\.(?!\d)/)
    .map(normalizeNumbers)
    .join(" ");
}

/**
 * Words for matching: NFKC, lower case, digits of any script and number words as ASCII numbers.
 * Keeps letters, combining marks and digits. BUG-066: dropping \p{M} broke Indic words into letters.
 */
export function tokens(text: string): string[] {
  return wordsToDigits(canonical(text))
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

// ---------------------------------------------------------------- grounding (BUG-066)

const MIN_COVERAGE = 0.8;
const MIN_RUN = 3;

type Seq = { toks: string[]; joined: string };
type Haystack = { words: Set<string>; seqs: Seq[] };

function seq(toks: string[]): Seq {
  return { toks, joined: ` ${toks.join(" ")} ` };
}

function haystack(input: string): Haystack {
  const raw = seq(tokens(input));
  // A Q&A quote may join consecutive transcript lines. The speaker tags and "[English: …]" lines
  // between them were not said, so runs are also looked for in the spoken words alone.
  const spoken = seq(
    tokens(
      parseTranscriptLines(input)
        .map((l) => l.text)
        .join("\n"),
    ),
  );
  return { words: new Set(raw.toks), seqs: spoken.joined === raw.joined ? [raw] : [raw, spoken] };
}

function coverageIn(src: string[], hay: Haystack): number {
  return src.length ? src.filter((t) => hay.words.has(t)).length / src.length : 0;
}

function contiguousIn(src: string[], hay: Haystack): boolean {
  if (!src.length) return false;
  const need = Math.min(MIN_RUN, src.length);
  const quote = ` ${src.join(" ")} `;
  return hay.seqs.some((s) => s.joined.includes(quote) || longestRun(src, s.toks, need) >= need);
}

/** Longest run of consecutive tokens shared by `a` and `b`; stops once it reaches `enough`. */
function longestRun(a: string[], b: string[], enough: number): number {
  let best = 0;
  let prev = new Array<number>(a.length + 1).fill(0);
  let cur = new Array<number>(a.length + 1).fill(0);
  for (const t of b) {
    for (let j = 1; j <= a.length; j++) {
      cur[j] = a[j - 1] === t ? prev[j - 1]! + 1 : 0;
      best = Math.max(best, cur[j]!);
    }
    if (best >= enough) return best;
    [prev, cur] = [cur, prev];
  }
  return best;
}

function groundedIn(src: string[], hay: Haystack): boolean {
  return contiguousIn(src, hay) && coverageIn(src, hay) >= MIN_COVERAGE;
}

/** Share of the quote's words found anywhere in the input: the old score, now Indic-safe. */
export function coverage(source: string, input: string): number {
  return coverageIn(tokens(source), haystack(input));
}

/**
 * True if the quote was said as one stretch: the whole quote appears in the input, or shares a
 * run of at least 3 words with it (the whole quote, if shorter).
 */
export function contiguousSupport(source: string, input: string): boolean {
  return contiguousIn(tokens(source), haystack(input));
}

/** BUG-066: contiguous and ≥ 0.8 coverage. Coverage alone kept invented Hindi items. */
export function isGrounded(source: string, input: string): boolean {
  return groundedIn(tokens(source), haystack(input));
}

/** Splits items by whether their `sourceText` was said, returning the dropped items for reporting. */
export function groundList<T extends { sourceText: string }>(
  items: T[],
  input: string,
): { kept: T[]; dropped: T[] } {
  const hay = haystack(input);
  const kept: T[] = [];
  const dropped: T[] = [];
  for (const item of items) (groundedIn(tokens(item.sourceText), hay) ? kept : dropped).push(item);
  return { kept, dropped };
}

// ---------------------------------------------------------------- value checks (BUG-067)

const DOSE_UNITS = [
  "tablet",
  "tablets",
  "tab",
  "tabs",
  "capsule",
  "capsules",
  "cap",
  "caps",
  "pill",
  "pills",
  "puff",
  "puffs",
  "drop",
  "drops",
  "sachet",
  "sachets",
  "spoon",
  "spoons",
  "teaspoon",
  "teaspoons",
  "tsp",
  "ml",
  "goli",
  "injection",
  "injections",
  "ampoule",
  "vial",
];
const DAY_WORDS = ["day", "days", "din"];
const WEEK_WORDS = new Set(["week", "weeks", "wk", "wks", "hafta", "hafte", "hafton"]);
const MONTH_WORDS = new Set([
  "month",
  "months",
  "mahina",
  "mahine",
  "mahino",
  "mahinon",
  "maheena",
  "maheene",
]);

/**
 * "a/an/do" count only right before a unit: "a tablet" is 1, but "twice a day" says nothing about 1.
 * Not after a frequency or a fraction either: "once a week" is no duration, "half a tablet" no 1.
 */
const COUNT_WORDS = new Map([
  ["a", { value: 1, before: new Set([...DOSE_UNITS, ...WEEK_WORDS, ...MONTH_WORDS]) }],
  ["an", { value: 1, before: new Set([...DOSE_UNITS, ...WEEK_WORDS, ...MONTH_WORDS]) }],
  ["do", { value: 2, before: new Set([...DOSE_UNITS, ...DAY_WORDS, ...WEEK_WORDS, ...MONTH_WORDS]) }],
]);

/** Fractions that normalizeNumbers() leaves as words ("aadhi goli", "dedh"). */
const FRACTION_WORDS = new Map([
  ["half", 0.5],
  ["aadha", 0.5],
  ["aadhi", 0.5],
  ["adha", 0.5],
  ["adhi", 0.5],
  ["dedh", 1.5],
  ["derh", 1.5],
  ["dhai", 2.5],
  ["dhaai", 2.5],
  ["adhai", 2.5],
]);
const FREQUENCY_WORDS = new Set(["once", "twice", "thrice", "time", "times", "baar"]);
const PLUS_HALF = new Set(["saadhe", "sadhe", "saade"]); // "saadhe teen" = 3.5
const VULGAR = new Map([
  ["½", 0.5],
  ["¼", 0.25],
  ["¾", 0.75],
]);
const SLASH_FRACTIONS = new Map([
  ["1/2", 0.5],
  ["1/4", 0.25],
  ["3/4", 0.75],
]);

type Quantity = { value: number; next: string | undefined };

/** Each number said in `text`, with the word after it. */
function quantities(text: string): Quantity[] {
  // Fractions first: NFKC turns "1½" into "1" + "1/2" (with a fraction slash), which reads as 11/2.
  const prepared = canonical(
    text.replace(/(\d*)([½¼¾])/g, (_, whole: string, f: string) => String(Number(whole) + VULGAR.get(f)!)),
  ).replace(/(?<![\d./])[13]\/[24](?![\d./])/g, (f) => String(SLASH_FRACTIONS.get(f) ?? f));
  const words =
    wordsToDigits(prepared)
      .toLowerCase()
      .match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? [];
  const out: Quantity[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const prev = words[i - 1] ?? "";
    const next = words[i + 1];
    const fraction = FRACTION_WORDS.get(w);
    const count = COUNT_WORDS.get(w);
    if (/^\d/.test(w) && next === "and" && words[i + 2] === "a" && words[i + 3] === "half") {
      out.push({ value: Number(w) + 0.5, next: words[i + 4] }); // "one and a half" is 1.5, not 1
      i += 3;
    } else if (/^\d/.test(w)) out.push({ value: Number(w), next });
    else if (fraction !== undefined) out.push({ value: fraction, next });
    else if (PLUS_HALF.has(w) && next !== undefined && /^\d/.test(next)) {
      out.push({ value: Number(next) + 0.5, next: words[i + 2] });
      i++;
    } else if (
      count &&
      next !== undefined &&
      count.before.has(next) &&
      !FREQUENCY_WORDS.has(prev) &&
      !FRACTION_WORDS.has(prev)
    ) {
      out.push({ value: count.value, next });
    }
  }
  return out;
}

function same(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

/**
 * Numbers in `text` after normalizeNumbers(): digits of any script, number words, ½ and Hindi
 * fractions, and "a/an/do" right before a unit ("a tablet" is 1, "do goli" is 2).
 */
export function numbersIn(text: string): number[] {
  return quantities(text).map((q) => q.value);
}

/**
 * True if `v` was said in `source`. "a/an/one/ek" count as 1 ("a/an" only before a unit). For a
 * value in days, "n weeks" also supports n×7 and "n months" n×30 (the unit word must follow n).
 */
export function valueSupported(v: number, source: string, unit?: DurationUnit): boolean {
  return quantities(source).some(
    (q) =>
      same(q.value, v) ||
      (unit === "days" &&
        q.next !== undefined &&
        ((WEEK_WORDS.has(q.next) && same(q.value * 7, v)) ||
          (MONTH_WORDS.has(q.next) && same(q.value * 30, v)))),
  );
}

export type RxField = "strength" | "dose" | "duration";

/**
 * Plan stage (BUG-067): the leading number of `strength`, each number in `dose`, and
 * `durationValue` must be in the row's own quote and in what was said: a quote can pass grounding
 * with one invented word ("for 7 days"). A failing field is nulled, never replaced. For dose and
 * duration the null then raises the missing_field flag, which blocks confirm.
 */
export function checkRxValues(
  row: LlmRx,
  input: string,
): { row: LlmRx; nulled: RxField[]; warnings: string[] } {
  const said = (v: number, unit?: DurationUnit) =>
    valueSupported(v, row.sourceText, unit) && valueSupported(v, input, unit);
  const out: LlmRx = { ...row };
  const nulled: RxField[] = [];
  const warnings: string[] = [];
  const fail = (field: RxField, value: string) => {
    nulled.push(field);
    warnings.push(
      `${row.generic || row.drugSpoken || "Medicine"}: couldn't find ${field} ${value} in what was said — check`,
    );
  };
  if (row.strength != null) {
    const lead = numbersIn(row.strength)[0];
    if (lead !== undefined && !said(lead)) {
      fail("strength", row.strength);
      out.strength = null;
    }
  }
  if (row.dose != null && !numbersIn(row.dose).every((n) => said(n))) {
    fail("dose", row.dose);
    out.dose = null;
  }
  if (row.durationValue != null && !said(row.durationValue, row.durationUnit ?? undefined)) {
    fail("duration", durationText(row.durationValue, row.durationUnit));
    // The unit goes too: merged into an existing row, a lone unit would pair with the old value.
    out.durationValue = null;
    out.durationUnit = null;
  }
  return { row: out, nulled, warnings };
}

function durationText(value: number, unit: DurationUnit | null): string {
  if (!unit) return String(value);
  return `${value} ${value === 1 ? unit.replace(/s$/, "") : unit}`;
}

/**
 * Findings stage (BUG-067, Should): every vital must be a number said in the dictation; a
 * temperature may also be the °C/°F conversion of one, within 0.2. A failing vital is dropped
 * with its unit or type (BP as a pair) and a warning. Nothing is filled in instead.
 */
export function checkVitals(
  vitals: Vitals,
  input: string,
): { vitals: Vitals; nulled: (keyof Vitals)[]; warnings: string[] } {
  const said = numbersIn(input);
  const heard = (v: number | null) => v == null || said.some((n) => same(n, v));
  const out: Vitals = { ...vitals };
  const nulled: (keyof Vitals)[] = [];
  const warnings: string[] = [];
  const check = (ok: boolean, label: string, fields: (keyof Vitals)[]) => {
    if (ok) return;
    for (const f of fields) out[f] = null;
    nulled.push(...fields);
    warnings.push(`Vitals: couldn't find ${label} in what was said — check`);
  };
  const v = vitals;
  const temp = v.tempValue;
  check(heard(v.bpSystolic) && heard(v.bpDiastolic), `BP ${v.bpSystolic ?? "?"}/${v.bpDiastolic ?? "?"}`, [
    "bpSystolic",
    "bpDiastolic",
  ]);
  check(heard(v.pulse), `pulse ${v.pulse}`, ["pulse"]);
  check(
    temp == null || said.some((n) => tempMatches(n, temp)),
    `temperature ${temp}${v.tempUnit ? ` °${v.tempUnit}` : ""}`,
    ["tempValue", "tempUnit"],
  );
  check(heard(v.spo2), `SpO2 ${v.spo2}`, ["spo2"]);
  check(heard(v.respRate), `respiratory rate ${v.respRate}`, ["respRate"]);
  check(heard(v.weightKg), `weight ${v.weightKg} kg`, ["weightKg"]);
  check(heard(v.heightCm), `height ${v.heightCm} cm`, ["heightCm"]);
  check(heard(v.sugarMgDl), `blood sugar ${v.sugarMgDl}`, ["sugarMgDl", "sugarType"]);
  return { vitals: out, nulled, warnings };
}

/** The said number itself, or its °C→°F or °F→°C conversion, within 0.2. */
function tempMatches(said: number, t: number): boolean {
  const near = (x: number) => Math.abs(x - t) <= 0.2 + 1e-9;
  return same(said, t) || near((said * 9) / 5 + 32) || near(((said - 32) * 5) / 9);
}
