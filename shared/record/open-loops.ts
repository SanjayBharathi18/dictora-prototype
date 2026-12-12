import { findDrugs } from "../clinical/match.ts";
import { isGrounded, tokens } from "../clinical/verify.ts";
import { escapeRe } from "../parse/words.ts";
import type { DurationUnit } from "../schemas/note.ts";
import type { BriefSource, LineMode, OpenLoop } from "../schemas/record.ts";
import { addDays } from "../time/days.ts";
import { visitChunkId } from "./chunks.ts";
import { labelDate, sourceLabel } from "./provenance.ts";
import { sameTest, testKey } from "./test-names.ts";
import { itemDay, type RecordItem, type RecordView, type RecordVisit } from "./view.ts";
import { ITEM_SOURCE, itemLabel } from "./item-label.ts";

/**
 * Open loops (CH-10.R4, P4.4): only what earlier visits left open, never the AI's own ideas (C1).
 *
 *   test       ordered in a visit, with no later result in the record (a later visit's findings, or an item
 *              whose title or extracted line names the same test, `test-names.ts`)
 *   referral   no later visit with a doctor of that specialty, or at a department of that name
 *   follow_up  no later visit at the same hospital
 *   stopped    "stop / discontinue / avoid <drug>", with the reason as said, from the note's advice and the
 *              doctor's own transcript lines (rules regex: "Rules mode"), plus the LLM's grounded finds
 *   watch      "if … tell me / come back", "watch for …", from the same words
 *
 * Pure: the record, today's date and the live extraction (already grounded by server/record/extract.ts) in;
 * the loops out, each with its source quote, visit, doctor and date.
 */

/** A stopped medicine or watch-for the LLM found in one visit; its `sourceText` passed `isGrounded`. */
export type LiveLoop = {
  kind: "stopped" | "watch";
  drug: string | null;
  reason: string | null;
  text: string;
  sourceText: string;
};

export function visitSource(
  v: RecordVisit,
  quote: string,
  chunkId: string | null,
  key: "doctor_confirmed" | "transcript" = "doctor_confirmed",
): BriefSource {
  return {
    sourceKey: key,
    label: sourceLabel(key, { doctor: v.doctor, date: v.date }).text,
    visitId: v.id,
    itemId: null,
    quote,
    date: v.date,
    doctor: v.doctor,
    chunkId,
  };
}

/** A record item as a source line of the brief, which the doctor she shares with reads ("her upload"). */
export function itemSource(it: RecordItem, quote: string, chunkId: string | null): BriefSource {
  return {
    sourceKey: ITEM_SOURCE[it.kind],
    label: itemLabel(it, "en-IN", "doctor").text,
    visitId: null,
    itemId: it.id,
    quote,
    date: it.date,
    doctor: it.author,
    chunkId,
  };
}

const PER_UNIT: Record<DurationUnit, number> = { days: 1, weeks: 7, months: 30 };
/** A follow-up due longer ago than this is history, not an open loop. */
const STALE_FOLLOW_UP_DAYS = 365;

const titleCase = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** Sentences of a line, as written. */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------- drug names

/** Common drug-name endings, for a medicine that is neither in the formulary nor in her record. */
const DRUG_SUFFIX =
  /\b[a-z]{2,}(?:fenac|profen|coxib|olol|pril|sartan|statin|prazole|tidine|mycin|cillin|floxacin|gliptin|gliflozin|glitazone|dipine|xaban|parin|farin|oxetine|azepam|zolam|semide|thiazide)\b/g;

type DrugHit = { name: string; start: number; end: number };

/** Medicines named in a text: the formulary (exact names and brands), her record's own drug names, and endings. */
export function drugsIn(text: string, known: readonly string[] = []): DrugHit[] {
  const lower = text.toLowerCase();
  const hits: DrugHit[] = [];
  for (const h of findDrugs(text))
    if (h.score === 1) hits.push({ name: h.entry.generic, start: h.start, end: h.end });
  for (const k of known) {
    const name = k.trim().toLowerCase();
    if (name.length < 4) continue;
    const re = new RegExp(`(?<![\\p{L}])${escapeRe(name)}(?![\\p{L}])`, "gu");
    for (const m of lower.matchAll(re))
      hits.push({ name: titleCase(k.trim()), start: m.index, end: m.index + m[0].length });
  }
  for (const m of lower.matchAll(DRUG_SUFFIX))
    hits.push({ name: titleCase(m[0]), start: m.index, end: m.index + m[0].length });
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: DrugHit[] = [];
  for (const h of hits) if (!out.some((o) => h.start < o.end && o.start < h.end)) out.push(h);
  return out;
}

/** Every drug name her record knows: prescriptions, what she said she takes, and items' medicine lines. */
export function recordDrugNames(record: RecordView): string[] {
  const names = new Set<string>();
  for (const v of record.visits) {
    for (const rx of v.note.plan.rx) names.add(rx.generic ?? rx.drugSpoken);
    for (const m of v.note.mentioned.currentMeds) names.add(m);
  }
  for (const it of record.items)
    for (const l of it.extract?.lines ?? []) if (l.medicine) names.add(l.medicine.name);
  return [...names].filter((n) => n.trim().length >= 4);
}

// ---------------------------------------------------------------- stopped medicines and watch-fors (rules)

const STOP_VERB =
  /\b(?:stop(?:ped|ping)?|discontinu(?:e|ed|ing)|avoid(?:ed)?|withdraw(?:n)?|cease|hold off)\b|\b(?:do not|don't|never|not to) take\b|\bno more\b/i;
const KEEP_TAKING =
  /\b(?:do not|don't|never|not to|must not|should not)\s+stop\b|\bcontinue\b|\bkeep taking\b/i;
const PASSIVE_STOP =
  /\b(?:was|were|is|has been|have been|been|be|got)\s+(?:stopped|discontinued|withdrawn)\b/i;
const REASON =
  /^\s*(?:(?:,\s*)?(?:because(?:\s+of)?|due\s+to|as|since|owing\s+to)\b|[:;—–(]|,?\s+-\s|,\s*(?=(?:it|this|that|which)\b))\s*(.+)$/i;

/** The reason after the drug, as said ("it caused the stomach burning"), or null. */
export function reasonAfter(rest: string): string | null {
  const r = REASON.exec(rest)?.[1]
    ?.replace(/[\s.)]+$/, "")
    .trim();
  return r && r.length >= 3 ? r : null;
}

/** "Stop diclofenac: it caused the stomach burning." → [{ drug: "Diclofenac", reason: "it caused …" }]. */
export function stopsIn(
  sentence: string,
  known: readonly string[] = [],
): { drug: string; reason: string | null }[] {
  if (KEEP_TAKING.test(sentence)) return [];
  const verb = STOP_VERB.exec(sentence);
  if (!verb) return [];
  const verbEnd = verb.index + verb[0].length;
  const drugs = drugsIn(sentence, known);
  // The object of "stop": the drugs right after the verb, up to the reason.
  const reasonAt = (() => {
    const m = /\s*(?:,\s*)?(?:because|due\s+to|\bas\b|since|owing\s+to)\b|[:;—–(]|\s-\s/i.exec(
      sentence.slice(verbEnd),
    );
    return m ? verbEnd + m.index : sentence.length;
  })();
  const after = drugs.filter((d) => d.start >= verbEnd && d.start < reasonAt && d.start - verbEnd <= 60);
  if (after.length) {
    const reason = reasonAfter(sentence.slice(after.at(-1)!.end));
    return after.map((d) => ({ drug: d.name, reason }));
  }
  if (!PASSIVE_STOP.test(sentence)) return [];
  const before = drugs.filter((d) => d.end <= verb.index).at(-1);
  return before ? [{ drug: before.name, reason: reasonAfter(sentence.slice(verbEnd)) }] : [];
}

const WATCH = [
  /\bif\b.{3,140}?\b(?:tell|inform|call|ring|phone|come back|come|return|see|show|report|contact|visit|go to|rush)\b/i,
  /\b(?:come back|return|see (?:me|us|a doctor|the doctor)|go to (?:the )?(?:hospital|emergency|casualty)|call)\b.{0,30}?\bif\b/i,
  /\bwatch (?:out )?for\b/i,
  /\blook out for\b/i,
  /\bin case of\b/i,
  /\bseek (?:medical )?(?:help|attention|care)\b/i,
];

/** True for a sentence in which a doctor names something to watch for. */
export function isWatchFor(sentence: string): boolean {
  return WATCH.some((re) => re.test(sentence));
}

const WATCH_STOP = new Set(
  "if your you the a an me us tell inform doctor come back please at once immediately to of and or is are any there it this that then straight away call see show report return".split(
    " ",
  ),
);
const watchWords = (text: string): Set<string> => new Set(tokens(text).filter((t) => !WATCH_STOP.has(t)));

/** The same watch-for in other words ("tell me" / "tell the doctor"). */
function sameWatch(a: string, b: string): boolean {
  const x = watchWords(a);
  const y = watchWords(b);
  if (!x.size || !y.size) return false;
  const shared = [...x].filter((t) => y.has(t)).length;
  return shared / Math.min(x.size, y.size) >= 0.75 || shared / new Set([...x, ...y]).size >= 0.5;
}

/**
 * The doctor's words in a visit, note advice first: what the stop and watch rules read. An advice line and the
 * words behind it are one entry with two texts: one instruction ("Watch for calf swelling…" is "If your calf
 * swells…"), so it is one watch-for, not two.
 */
type Said = { texts: string[]; source: BriefSource };

function doctorSaid(v: RecordVisit): Said[] {
  const out: Said[] = [];
  for (const a of v.note.plan.advice) {
    const source = visitSource(v, a.sourceText, visitChunkId(v.id, `adv:${a.id}`));
    const spoken = a.sourceText.trim() && a.sourceText.trim() !== a.text.trim();
    out.push({ texts: spoken ? [a.text, a.sourceText] : [a.text], source });
  }
  v.transcript.forEach((l, i) => {
    if (l.speaker !== "doctor") return;
    const text = l.english?.trim() || l.text;
    for (const s of sentences(text))
      out.push({ texts: [s], source: visitSource(v, s, visitChunkId(v.id, `t:${i + 1}`), "transcript") });
  });
  return out;
}

/** Where a live find is in the visit: the advice or the doctor's line that holds its words. */
function liveSource(v: RecordVisit, item: LiveLoop): BriefSource {
  for (const a of v.note.plan.advice)
    if (isGrounded(item.sourceText, `${a.text}\n${a.sourceText}`))
      return visitSource(v, a.sourceText, visitChunkId(v.id, `adv:${a.id}`));
  for (const [i, l] of v.transcript.entries())
    if (l.speaker === "doctor" && isGrounded(item.sourceText, `${l.text}\n${l.english ?? ""}`))
      return visitSource(v, item.sourceText, visitChunkId(v.id, `t:${i + 1}`), "transcript");
  return visitSource(v, item.sourceText, null, "transcript");
}

const loop = (
  id: string,
  kind: OpenLoop["kind"],
  text: string,
  source: BriefSource,
  mode: LineMode,
  extra: Partial<Pick<OpenLoop, "detail" | "due" | "drug" | "reason">> = {},
): OpenLoop => ({
  ...source,
  id,
  kind,
  text,
  mode,
  also: [],
  detail: extra.detail ?? null,
  due: extra.due ?? null,
  drug: extra.drug ?? null,
  reason: extra.reason ?? null,
});

const stopText = (drug: string, reason: string | null) => `${drug} stopped${reason ? `: ${reason}` : ""}.`;

/** When and by whom, and that visit's diagnoses as written: facts side by side, no inference. */
const stopDetail = (v: RecordVisit): string => {
  const dx = v.note.diagnosis.filter((d) => d.kind !== "rule_out").map((d) => d.text);
  return `Stopped ${labelDate(v.date)}${v.doctor ? ` by ${v.doctor}` : ""}${dx.length ? ` · diagnosis that visit: ${dx.join("; ")}` : ""}`;
};

const saidDetail = (v: RecordVisit): string =>
  `Said ${labelDate(v.date)}${v.doctor ? ` by ${v.doctor}` : ""}`;

function stoppedAndWatch(record: RecordView, live: ReadonlyMap<string, readonly LiveLoop[]>): OpenLoop[] {
  const known = recordDrugNames(record);
  const stops: OpenLoop[] = [];
  const watches: OpenLoop[] = [];
  // Each watch-for's words (an advice line and the words behind it, or a sentence): a new one in any of them is it.
  const watchTexts = new Map<OpenLoop, string[]>();
  const sameAs = (texts: string[]) =>
    watches.find((x) => (watchTexts.get(x) ?? [x.text]).some((a) => texts.some((b) => sameWatch(a, b))));
  const addWatch = (w: OpenLoop, texts: string[]) => {
    watches.push(w);
    watchTexts.set(w, texts);
  };
  // Newest visit first: a later word on the same drug or the same sign wins.
  for (const v of record.visits) {
    const said = doctorSaid(v);
    for (const s of said) {
      for (const st of s.texts.flatMap((text) => stopsIn(text, known))) {
        if (stops.some((x) => x.drug?.toLowerCase() === st.drug.toLowerCase())) continue;
        stops.push(
          loop(
            `loop:stop:${v.id}:${st.drug.toLowerCase()}`,
            "stopped",
            stopText(st.drug, st.reason),
            s.source,
            "rules",
            {
              drug: st.drug,
              reason: st.reason,
              detail: stopDetail(v),
            },
          ),
        );
      }
      const w = s.texts.find(isWatchFor);
      if (w && !sameAs(s.texts))
        addWatch(
          loop(`loop:watch:${v.id}:${watches.length + 1}`, "watch", w.trim(), s.source, "rules", {
            detail: saidDetail(v),
          }),
          s.texts,
        );
    }
    for (const item of live.get(v.id) ?? []) {
      if (item.kind === "stopped" && item.drug) {
        const same = stops.find((x) => x.drug?.toLowerCase() === item.drug!.toLowerCase());
        if (same) {
          if (same.visitId === v.id) same.mode = "live";
          continue;
        }
        stops.push(
          loop(
            `loop:stop:${v.id}:${item.drug.toLowerCase()}`,
            "stopped",
            stopText(titleCase(item.drug), item.reason),
            liveSource(v, item),
            "live",
            { drug: titleCase(item.drug), reason: item.reason, detail: stopDetail(v) },
          ),
        );
      } else if (item.kind === "watch") {
        const same = sameAs([item.text, item.sourceText]);
        if (same) {
          if (same.visitId === v.id) same.mode = "live";
          continue;
        }
        addWatch(
          loop(
            `loop:watch:${v.id}:${watches.length + 1}`,
            "watch",
            item.text.trim(),
            liveSource(v, item),
            "live",
            { detail: saidDetail(v) },
          ),
          [item.text, item.sourceText],
        );
      }
    }
  }
  // A drug prescribed again after it was stopped is no longer stopped.
  const restarted = (s: OpenLoop) =>
    record.visits.some(
      (v) =>
        v.date > (s.date ?? "") &&
        v.note.plan.rx.some((rx) => (rx.generic ?? rx.drugSpoken).toLowerCase() === s.drug?.toLowerCase()),
    );
  return [...stops.filter((s) => !restarted(s)), ...watches];
}

// ---------------------------------------------------------------- tests, referrals, follow-ups (from the note)

/** Words of a specialty or department, cut to 5 letters: "Orthopaedics OPD" → ["ortho"]. */
const SPECIALTY_NOISE = new Set([
  "opd",
  "dept",
  "department",
  "clinic",
  "unit",
  "and",
  "for",
  "the",
  "general",
  "ward",
]);
const stems = (text: string | null): string[] =>
  (text ?? "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !SPECIALTY_NOISE.has(w))
    .map((w) => w.slice(0, 5));

function pendingTests(record: RecordView): OpenLoop[] {
  const out: OpenLoop[] = [];
  const seen = new Set<string>();
  for (const v of record.visits) {
    for (const t of v.note.plan.investigations) {
      const name = `${t.name}${t.specifics ? ` (${t.specifics})` : ""}`;
      const key = testKey(name) ?? t.name.trim().toLowerCase();
      if (seen.has(key)) continue; // ordered again later: the newest order stands
      seen.add(key);
      const laterVisit = record.visits.some(
        (w) =>
          w.date > v.date &&
          [w.note.findings.notes ?? "", ...w.note.findings.exam.map((e) => e.finding)].some((x) =>
            sameTest(name, x),
          ),
      );
      const laterItem = record.items.some(
        (it) =>
          itemDay(it) >= v.date &&
          [it.title, it.extract?.title ?? "", ...(it.extract?.lines ?? []).map((l) => l.test ?? l.text)].some(
            (x) => sameTest(name, x),
          ),
      );
      if (laterVisit || laterItem) continue;
      out.push(
        loop(
          `loop:test:${v.id}:${t.id}`,
          "test",
          `${name}: ordered, no result in the record yet`,
          visitSource(v, t.sourceText, visitChunkId(v.id, `inv:${t.id}`)),
          "note",
          { detail: `Ordered ${labelDate(v.date)}${v.doctor ? ` by ${v.doctor}` : ""}` },
        ),
      );
    }
  }
  return out;
}

function referrals(record: RecordView): OpenLoop[] {
  const out: OpenLoop[] = [];
  const listed: string[][] = [];
  for (const v of record.visits) {
    const r = v.note.plan.referral;
    if (!r) continue;
    const want = stems(r.to);
    const seen = record.visits.some(
      (w) => w.date > v.date && [...stems(w.specialty), ...stems(w.department)].some((s) => want.includes(s)),
    );
    // Referred again later to the same specialty: the newest referral stands.
    if (seen || listed.some((l) => l.some((s) => want.includes(s)))) continue;
    listed.push(want);
    out.push(
      loop(
        `loop:ref:${v.id}`,
        "referral",
        `Referral to ${r.to}${r.reason ? `: ${r.reason}` : ""}`,
        visitSource(v, r.sourceText, visitChunkId(v.id, "ref")),
        "note",
        {
          detail: `Referred ${labelDate(v.date)}${v.doctor ? ` by ${v.doctor}` : ""}; no visit to ${r.to} since`,
        },
      ),
    );
  }
  return out;
}

function followUps(record: RecordView, today: string): OpenLoop[] {
  const out: OpenLoop[] = [];
  for (const v of record.visits) {
    const f = v.note.plan.followUp;
    if (!f) continue;
    if (record.visits.some((w) => w.date > v.date && w.hospitalId === v.hospitalId)) continue;
    const due =
      f.afterValue != null && f.afterUnit
        ? addDays(v.date, Math.ceil(f.afterValue * PER_UNIT[f.afterUnit]))
        : null;
    if (due && due < addDays(today, -STALE_FOLLOW_UP_DAYS)) continue;
    // "2 weeks after 5 Dec 2026": from the visit, as the due date is ("in 2 weeks" reads as from today).
    const when = [
      f.afterValue != null && f.afterUnit
        ? `${f.afterValue} ${f.afterValue === 1 ? f.afterUnit.replace(/s$/, "") : f.afterUnit} after ${labelDate(v.date)}`
        : "",
      f.condition ?? "",
    ]
      .filter(Boolean)
      .join(", ");
    const who = [v.doctor, v.hospital].filter(Boolean).join(", ");
    out.push(
      loop(
        `loop:fu:${v.id}`,
        "follow_up",
        `Follow-up${who ? ` with ${who}` : ""}: ${when || "as the doctor said"}`,
        visitSource(v, f.sourceText, visitChunkId(v.id, "fu")),
        "note",
        {
          due,
          detail: due
            ? `${due < today ? "Was due" : "Due"} ${labelDate(due)}`
            : `Asked for on ${labelDate(v.date)}`,
        },
      ),
    );
  }
  return out;
}

/** Every open loop of the record, by kind (tests, referrals, follow-ups, stopped, watch), newest first. */
export function openLoops(
  record: RecordView,
  opts: { today: string; live?: ReadonlyMap<string, readonly LiveLoop[]> },
): OpenLoop[] {
  return [
    ...pendingTests(record),
    ...referrals(record),
    ...followUps(record, opts.today),
    ...stoppedAndWatch(record, opts.live ?? new Map()),
  ];
}
