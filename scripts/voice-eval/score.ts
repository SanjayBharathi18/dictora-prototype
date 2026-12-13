import { z } from "zod";
import { SpeakerRole } from "../../shared/schemas/api.ts";

/**
 * Scoring for the voice bench: what the server heard in each chunk against the scripted turns.
 * Pure functions, so `node --test scripts/voice-eval/score.test.ts` covers them without audio or a server.
 *
 * Heard turns are aligned to the script by order and by the words of their English: a heard turn may only
 * match a scripted turn that overlaps its chunk, matches keep the script's order, and several heard turns may
 * match one scripted turn (a turn split across two chunks). A heard turn whose English shares too little with
 * every allowed turn stays unmatched, and a scripted turn nobody matched counts as missed.
 */

/** Who says a scripted turn: never "unknown". */
const ScriptRole = SpeakerRole.exclude(["unknown"]);

/** One scenario's truth.json, as scripts/voice-eval/generate.py writes it. */
export const Truth = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(["conversation", "consent"]),
  patient: z.object({
    age: z.number().int().min(0).max(130),
    sex: z.enum(["M", "F", "O"]),
    language: z.string(),
  }),
  durationMs: z.number(),
  turns: z.array(
    z.object({
      index: z.number().int(),
      role: ScriptRole,
      label: z.string().nullable(),
      lang: z.string(),
      text: z.string(),
      english: z.string(),
      startMs: z.number(),
      endMs: z.number(),
    }),
  ),
  chunks: z.array(
    z.object({
      index: z.number().int(),
      file: z.string(),
      startMs: z.number(),
      endMs: z.number(),
      lang: z.string(),
      withVisit: z.boolean(),
      turns: z.array(
        z.object({ index: z.number().int(), overlapMs: z.number(), ofTurn: z.number(), ofChunk: z.number() }),
      ),
    }),
  ),
});
export type Truth = z.infer<typeof Truth>;

/** One turn as the server heard it. */
export type HeardTurn = {
  speaker: SpeakerRole;
  label: string | null;
  lang: string;
  text: string;
  english: string;
};

/** What one posted chunk gave back. `status` is 0 when no reply came (offline, timeout). */
export type ChunkResult = {
  chunk: number;
  ms: number;
  status: number;
  code: string | null;
  turns: HeardTurn[];
  /** The reply carried `turns`; without them the chunk is one turn by "unknown". */
  turnsGiven: boolean;
};

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The reply's turns; a reply without `turns` is the whole chunk as one turn whose speaker is "unknown". */
export function heardTurns(reply: unknown): { turns: HeardTurn[]; given: boolean } {
  const r = (reply ?? {}) as Record<string, unknown>;
  const lang = str(r["lang"]);
  const raw = Array.isArray(r["turns"]) ? (r["turns"] as unknown[]) : [];
  const given = raw.length > 0;
  const list: HeardTurn[] = given
    ? raw.map((t) => {
        const o = (t ?? {}) as Record<string, unknown>;
        const speaker = SpeakerRole.catch("unknown").parse(o["speaker"]);
        return {
          speaker,
          label: str(o["label"]) || null,
          lang: str(o["lang"]) || lang,
          text: str(o["text"]),
          english: str(o["english"]),
        };
      })
    : [{ speaker: "unknown", label: null, lang, text: str(r["text"]), english: str(r["english"]) }];
  return {
    turns: list
      .map((t) => ({ ...t, english: t.english || t.text, text: t.text || t.english }))
      .filter((t) => t.text),
    given,
  };
}

const NUMBERS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
};
const ARTICLES = new Set(["a", "an", "the"]);
/** Words too common to tell two turns apart; left out when aligning (not when scoring meaning). */
const FUNCTION_WORDS = new Set(
  (
    "i me my you your he him his she her it its we our they them their is are was were be been am do does did " +
    "have has had to of and or in on at for with this that there so but not any some 1 s"
  ).split(" "),
);

/** Lower-case words and numbers (Indic letters kept whole); number words become digits, articles go. */
export function tokens(s: string): string[] {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w && !ARTICLES.has(w))
    .map((w) => NUMBERS[w] ?? w);
}

function common(a: readonly string[], b: readonly string[]): number {
  const left = new Map<string, number>();
  for (const w of a) left.set(w, (left.get(w) ?? 0) + 1);
  let n = 0;
  for (const w of b) {
    const k = left.get(w) ?? 0;
    if (k > 0) {
      n++;
      left.set(w, k - 1);
    }
  }
  return n;
}

/** Token F1 of two texts (SQuAD style): 1 when both are empty, 0 when one is. */
export function tokenF1(heard: string, truth: string): number {
  const h = tokens(heard);
  const t = tokens(truth);
  if (!h.length || !t.length) return h.length === t.length ? 1 : 0;
  const n = common(h, t);
  return n ? (2 * n) / (h.length + t.length) : 0;
}

function contentTokens(s: string): string[] {
  const all = tokens(s);
  const content = all.filter((w) => !FUNCTION_WORDS.has(w));
  return content.length ? content : all;
}

/**
 * The Dice overlap of two turns' words, or half the share of the shorter side's words when that is higher:
 * a fragment of a split turn still matches its turn, and a short question inside a long answer does not
 * match as well as the answer itself.
 */
function similarity(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const n = common(a, b);
  return Math.max((2 * n) / (a.length + b.length), n / Math.min(a.length, b.length) / 2);
}

/** Below this a heard turn is not matched to a scripted one. */
const MIN_SIMILARITY = 0.25;
/** Added for matching a scripted turn not matched yet, so a tie goes to covering more of the script. */
const NEW_TURN_BONUS = 0.05;

/**
 * Matches heard turns (in the order heard) to scripted turns: each heard turn to one of its `candidates` or
 * to none, in non-decreasing script order, for the largest total similarity of their English.
 */
export function align(
  heard: readonly { english: string; candidates: readonly number[] }[],
  script: readonly string[],
): { truth: number | null; similarity: number }[] {
  const m = script.length;
  const scriptTokens = script.map(contentTokens);
  const sims = heard.map((h) => {
    const words = contentTokens(h.english);
    return script.map((_, j) => {
      if (!h.candidates.includes(j)) return 0;
      const s = similarity(words, scriptTokens[j]!);
      return s >= MIN_SIMILARITY ? s : 0;
    });
  });
  // State s = 1 + the last scripted turn matched so far (0: none yet).
  let best: number[] = [0, ...Array<number>(m).fill(-Infinity)];
  const steps: { from: number[]; to: number[] }[] = [];
  for (const row of sims) {
    const next = [...best];
    const from = best.map((_, s) => s);
    const to = best.map(() => -1);
    let runMax = -Infinity; // the best state before turn j: the last match earlier than j, or none
    let runArg = 0;
    for (let j = 0; j < m; j++) {
      if (best[j]! > runMax) {
        runMax = best[j]!;
        runArg = j;
      }
      const sim = row[j]!;
      if (sim <= 0) continue;
      const fresh = runMax + sim + NEW_TURN_BONUS; // turn j, not matched before
      const again = best[j + 1]! + sim; // turn j again: the heard turn before matched it too (a split)
      const [value, s] = fresh >= again ? [fresh, runArg] : [again, j + 1];
      if (value > -Infinity && value >= next[j + 1]!) {
        next[j + 1] = value;
        from[j + 1] = s;
        to[j + 1] = j;
      }
    }
    steps.push({ from, to });
    best = next;
  }
  let state = best.indexOf(Math.max(...best));
  const out: { truth: number | null; similarity: number }[] = [];
  for (let i = heard.length - 1; i >= 0; i--) {
    const step = steps[i]!;
    const j = step.to[state]!;
    out.unshift(j >= 0 ? { truth: j, similarity: sims[i]![j]! } : { truth: null, similarity: 0 });
    state = step.from[state]!;
  }
  return out;
}

const RELATIONS: [string, RegExp][] = [
  ["grandmother", /\b(grand ?mother|grandma|granny|paati|patti|nani|dadi|ajji|avva)\b/],
  ["grandfather", /\b(grand ?father|grandpa|thatha|thatta|nana|dada|tata)\b/],
  ["father", /\b(father|dad|daddy|papa|appa|pita|pitaji|abba|nanna|bapu)\b/],
  ["mother", /\b(mother|mom|mum|mummy|mommy|amma|maa|mata|ammi)\b/],
  ["son", /\b(son|beta|magan|maga|koduku)\b/],
  ["daughter", /\b(daughter|beti|magal|magalu|kuthuru)\b/],
  ["wife", /\b(wife|patni|manaivi|hendathi|bharya)\b/],
  ["husband", /\b(husband|pati|kanavan|ganda|bhartha)\b/],
];

/** A relation label in one word, so "Dad", "Appa" and "Patient's father" all read "father". */
export function relation(label: string | null): string {
  const s = (label ?? "").toLowerCase().trim();
  return RELATIONS.find(([, re]) => re.test(s))?.[0] ?? s.replace(/[^\p{L}\p{N} ]+/gu, "").trim();
}

const baseLang = (lang: string) => lang.toLowerCase().split(/[-_]/)[0] ?? "";

/** Counts that add up across scenarios; `rates` turns them into the scores. */
export type Counts = {
  chunks: number;
  posted: number;
  ok: number;
  truthTurns: number;
  heard: number;
  /** Scripted turns at least one heard turn matched. */
  matchedTurns: number;
  /** Heard turns matched to a scripted turn. */
  pairs: number;
  roleRight: number;
  langRight: number;
  unknown: number;
  companionTruth: number;
  companionHeard: number;
  labelRight: number;
  meaningSum: number;
  bagCommon: number;
  bagHeard: number;
  bagTruth: number;
  latencies: number[];
  errors: Record<string, number>;
  rolesTruth: string[];
  rolesHeard: string[];
};

export type Link = { chunk: number; turn: number; truth: number | null; similarity: number };

/** Scores one scenario: its truth and what each posted chunk gave back, in order. */
export function scoreScenario(
  truth: Truth,
  results: readonly ChunkResult[],
): { counts: Counts; links: Link[] } {
  const heard = results.flatMap((r) => r.turns.map((t, turn) => ({ chunk: r.chunk, turn, t })));
  const candidates = new Map(truth.chunks.map((c) => [c.index, c.turns.map((x) => x.index)]));
  const position = new Map(truth.turns.map((t, i) => [t.index, i]));
  const aligned = align(
    heard.map((h) => ({
      english: h.t.english,
      candidates: (candidates.get(h.chunk) ?? []).map((x) => position.get(x) ?? -1),
    })),
    truth.turns.map((t) => t.english),
  );
  const links: Link[] = heard.map((h, i) => ({ chunk: h.chunk, turn: h.turn, ...aligned[i]! }));

  const byTurn = new Map<number, HeardTurn[]>();
  links.forEach((l, i) => {
    if (l.truth === null) return;
    byTurn.set(l.truth, [...(byTurn.get(l.truth) ?? []), heard[i]!.t]);
  });

  let roleRight = 0;
  let langRight = 0;
  let meaningSum = 0;
  let companionTruth = 0;
  let companionHeard = 0;
  let labelRight = 0;
  truth.turns.forEach((t, j) => {
    const mine = byTurn.get(j) ?? [];
    roleRight += mine.filter((h) => h.speaker === t.role).length;
    langRight += mine.filter((h) => baseLang(h.lang) === baseLang(t.lang)).length;
    if (mine.length) meaningSum += tokenF1(mine.map((h) => h.english).join(" "), t.english);
    if (t.role !== "companion") return;
    companionTruth++;
    const asCompanion = mine.filter((h) => h.speaker === "companion");
    if (!asCompanion.length) return;
    companionHeard++;
    if (asCompanion.some((h) => relation(h.label) === relation(t.label))) labelRight++;
  });

  const errors: Record<string, number> = {};
  for (const r of results) if (r.code) errors[r.code] = (errors[r.code] ?? 0) + 1;
  const bagHeard = tokens(heard.map((h) => h.t.english).join(" "));
  const bagTruth = tokens(truth.turns.map((t) => t.english).join(" "));
  const distinct = (xs: string[]) => [...new Set(xs)].sort();

  return {
    links,
    counts: {
      chunks: truth.chunks.length,
      posted: results.length,
      ok: results.filter((r) => r.status === 200).length,
      truthTurns: truth.turns.length,
      heard: heard.length,
      matchedTurns: byTurn.size,
      pairs: links.filter((l) => l.truth !== null).length,
      roleRight,
      langRight,
      unknown: heard.filter((h) => h.t.speaker === "unknown").length,
      companionTruth,
      companionHeard,
      labelRight,
      meaningSum,
      bagCommon: common(bagHeard, bagTruth),
      bagHeard: bagHeard.length,
      bagTruth: bagTruth.length,
      latencies: results.map((r) => r.ms),
      errors,
      rolesTruth: distinct(truth.turns.map((t) => t.role)),
      rolesHeard: distinct(heard.map((h) => h.t.speaker).filter((s) => s !== "unknown")),
    },
  };
}

/** Adds up scenarios' counts, for the overall row. */
export function addCounts(all: readonly Counts[]): Counts {
  const sum = (k: keyof Counts) => all.reduce((n, c) => n + (c[k] as number), 0);
  const errors: Record<string, number> = {};
  for (const c of all) for (const [k, v] of Object.entries(c.errors)) errors[k] = (errors[k] ?? 0) + v;
  const union = (k: "rolesTruth" | "rolesHeard") => [...new Set(all.flatMap((c) => c[k]))].sort();
  return {
    chunks: sum("chunks"),
    posted: sum("posted"),
    ok: sum("ok"),
    truthTurns: sum("truthTurns"),
    heard: sum("heard"),
    matchedTurns: sum("matchedTurns"),
    pairs: sum("pairs"),
    roleRight: sum("roleRight"),
    langRight: sum("langRight"),
    unknown: sum("unknown"),
    companionTruth: sum("companionTruth"),
    companionHeard: sum("companionHeard"),
    labelRight: sum("labelRight"),
    meaningSum: sum("meaningSum"),
    bagCommon: sum("bagCommon"),
    bagHeard: sum("bagHeard"),
    bagTruth: sum("bagTruth"),
    latencies: all.flatMap((c) => c.latencies),
    errors,
    rolesTruth: union("rolesTruth"),
    rolesHeard: union("rolesHeard"),
  };
}

/** The p-th percentile (0–1) by nearest rank; 0 for none. */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))]!;
}

/** The scores, from 0 to 1; null when there was nothing to score (no turn matched, no companion). */
export function rates(c: Counts) {
  const div = (a: number, b: number) => (b ? a / b : null);
  return {
    turnRecall: div(c.matchedTurns, c.truthTurns),
    roleAccuracy: div(c.roleRight, c.pairs),
    unknownShare: div(c.unknown, c.heard),
    companionRecall: div(c.companionHeard, c.companionTruth),
    labelMatch: div(c.labelRight, c.companionHeard),
    langAccuracy: div(c.langRight, c.pairs),
    meaningF1: div(c.meaningSum, c.matchedTurns),
    bagF1: div(2 * c.bagCommon, c.bagHeard + c.bagTruth),
    latencyMs: {
      p50: percentile(c.latencies, 0.5),
      p95: percentile(c.latencies, 0.95),
      max: c.latencies.length ? Math.max(...c.latencies) : 0,
    },
  };
}
