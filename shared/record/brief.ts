import { tokens } from "../clinical/verify.ts";
import { courseDays } from "../patient/reminders.ts";
import { addDays } from "../time/days.ts";
import type {
  Brief,
  BriefLine,
  BriefProcedure,
  BriefSince,
  BriefSource,
  LineMode,
  OpenLoop,
} from "../schemas/record.ts";
import { extractLineText, itemChunkId, rxText, visitChunkId } from "./chunks.ts";
import { itemSource, openLoops, visitSource, type LiveLoop } from "./open-loops.ts";
import { doneProcedures, plannedProcedures, procedureById, type PlannedProcedure } from "./procedures.ts";
import { labelDate, sourceLabel } from "./provenance.ts";
import { testKeysIn } from "./test-names.ts";
import { itemDay, type RecordItem, type RecordView, type RecordVisit } from "./view.ts";

/**
 * The next doctor's brief (CH-10.R3, P4.3): one screen, built deterministically from the visible record so it
 * works with zero keys. Every line carries its source (`sourceKey`, label, visit or item, quote) (C19).
 *
 *   problems     diagnoses across visits (not differential or rule-out), merged by name, newest wording first;
 *                long-term conditions mentioned in visits or on her file; diagnosis lines read from items
 *   medicines    one line per drug: its latest prescription, whoever wrote it (a visit's, or a medicine line
 *                read from an item), as of its date, minus finished courses and drugs a doctor stopped on or
 *                after it; an older prescription still running on that date is its other source ("also").
 *                A row with no duration (SOS, "continue as before") counts for 30 days, as her reminders do,
 *                and shows no end date: "no duration given"
 *   allergies    on her file, and any mentioned in a visit
 *   results      lab values and impressions read from items; findings that name a test; BP and sugar readings
 *   loops        `open-loops.ts`
 *
 * Report impressions are shown once, under results. Pure: record, today and the live extraction in.
 */

const line = (
  id: string,
  text: string,
  source: BriefSource,
  extra: { detail?: string | null; mode?: LineMode; also?: BriefSource[] } = {},
): BriefLine => ({
  ...source,
  id,
  text,
  detail: extra.detail ?? null,
  mode: extra.mode ?? "note",
  also: extra.also ?? [],
});

/** Her file (allergies, long-term conditions) is shown with her latest visible visit, where it was checked. */
function fileSource(record: RecordView, quote: string): BriefSource {
  const v = record.visits[0];
  if (v) return visitSource(v, quote, visitChunkId(v.id, "file"));
  return {
    sourceKey: "doctor_confirmed",
    label: sourceLabel("doctor_confirmed").text,
    visitId: null,
    itemId: null,
    quote,
    date: null,
    doctor: null,
    chunkId: null,
  };
}

// ---------------------------------------------------------------- problems

const ABBREV: Record<string, string> = {
  t2dm: "type 2 diabetes",
  t1dm: "type 1 diabetes",
  dm: "diabetes",
  htn: "hypertension",
  oa: "osteoarthritis",
  ra: "rheumatoid arthritis",
  copd: "obstructive pulmonary disease",
  ckd: "kidney disease",
  cad: "coronary artery disease",
  ihd: "ischemic heart disease",
  gerd: "gastroesophageal reflux disease",
  uti: "urinary tract infection",
  urti: "upper respiratory tract infection",
  tb: "tuberculosis",
  ii: "2",
};
const QUALIFIERS = new Set(
  (
    "provisional final primary secondary severe mild moderate acute chronic known case uncontrolled controlled " +
    "poorly well suspected probable possible likely early advanced stage grade with without of the a an and in " +
    "on to mellitus history"
  ).split(" "),
);

/** The words that name a problem: abbreviations spelt out, British spellings and qualifiers evened out. */
export function problemWords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of tokens(text)) {
    for (const t of (ABBREV[raw] ?? raw).split(" ")) {
      if (QUALIFIERS.has(t) || (t.length === 1 && !/\d/.test(t))) continue;
      const w = t.replace(/ae/g, "e").replace(/oe/g, "e");
      out.add(w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);
    }
  }
  return out;
}

/** The same problem: the same words, or one name (two words or more) inside the other. */
export function sameProblem(a: Set<string>, b: Set<string>): boolean {
  if (!a.size || !b.size) return false;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  const inside = [...small].every((w) => big.has(w));
  return inside && (small.size === big.size || small.size >= 2);
}

type Problem = { words: Set<string>; text: string; sources: BriefSource[]; dates: string[]; onFile: boolean };

/** A paper's field name before its diagnosis: "Diagnosis:", "Final diagnosis -", "Impression:". */
const DX_FIELD =
  /^\s*(?:(final|provisional|clinical|discharge|primary)\s+)?(?:diagnos[ie]s|dx|impression)\s*[:–—-]\s*/i;

/** "Diagnosis: Age-related cataract, right eye" → the problem without the field name; provisional when it says so. */
function paperDiagnosis(text: string): { text: string; provisional: boolean } {
  const m = DX_FIELD.exec(text);
  const rest = m ? text.slice(m[0].length).trim() : "";
  if (!m || !rest) return { text: text.trim(), provisional: false };
  return { text: rest, provisional: m[1]?.toLowerCase() === "provisional" };
}

function problems(record: RecordView): BriefLine[] {
  const list: Problem[] = [];
  const add = (text: string, source: BriefSource, opts: { onFile?: boolean; display?: string } = {}) => {
    const words = problemWords(text);
    if (!words.size) return;
    const same = list.find((p) => sameProblem(p.words, words));
    if (same) {
      if (!same.sources.some((s) => s.visitId === source.visitId && s.itemId === source.itemId))
        same.sources.push(source);
      // Her file is cited with her latest visit, which may never have noted it: not a visit that noted it.
      if (source.date && !opts.onFile) same.dates.push(source.date);
      same.onFile ||= !!opts.onFile;
      return;
    }
    list.push({
      words,
      text: opts.display ?? text,
      sources: [source],
      dates: source.date && !opts.onFile ? [source.date] : [],
      onFile: !!opts.onFile,
    });
  };
  for (const v of record.visits) {
    for (const d of v.note.diagnosis) {
      if (d.kind === "differential" || d.kind === "rule_out") continue;
      add(d.text, visitSource(v, d.sourceText, visitChunkId(v.id, `dx:${d.id}`)), {
        display: d.kind === "provisional" ? `${d.text} (provisional)` : d.text,
      });
    }
    for (const c of v.note.mentioned.chronic) add(c, visitSource(v, c, visitChunkId(v.id, "mentioned")));
  }
  for (const it of record.items)
    for (const l of it.extract?.lines ?? [])
      if (l.kind === "diagnosis") {
        const dx = paperDiagnosis(l.text);
        add(dx.text, itemSource(it, l.text, itemChunkId(it.id, l.id)), {
          display: dx.provisional ? `${dx.text} (provisional)` : dx.text,
        });
      }
  for (const c of record.patient.chronic) add(c, fileSource(record, c), { onFile: true });

  return list.map((p, i) => {
    const dates = [...new Set(p.dates)].sort();
    const noted =
      dates.length > 1
        ? `Noted at ${dates.length} visits, ${labelDate(dates[0]!)} to ${labelDate(dates.at(-1)!)}`
        : dates.length === 1
          ? `Noted ${labelDate(dates[0]!)}`
          : null;
    const detail = noted ? `${noted}${p.onFile ? " · on her file" : ""}` : "On her file";
    const [first, ...also] = p.sources;
    return line(`problem:${i + 1}`, p.text, first!, { detail, also });
  });
}

// ---------------------------------------------------------------- medicines

/** "14 days", "2 weeks", "1 month" → days; null when it isn't a duration. */
export function durationDays(text: string | null): number | null {
  const m = /(\d+(?:\.\d+)?)\s*(day|week|month)s?\b/i.exec(text ?? "");
  if (!m) return null;
  const per = m[2]!.toLowerCase() === "month" ? 30 : m[2]!.toLowerCase() === "week" ? 7 : 1;
  return Math.ceil(Number(m[1]) * per);
}

/** One prescription of a drug, from a visit or an item: when, until when it counts, and its line. */
type Prescribed = { at: string; key: string; drug: string; last: string; line: BriefLine };

function medicines(record: RecordView, loops: OpenLoop[], today: string): BriefLine[] {
  const stoppedOn = new Map<string, string>();
  for (const l of loops)
    if (l.kind === "stopped" && l.drug && l.date) {
      const k = l.drug.toLowerCase();
      if ((stoppedOn.get(k) ?? "") < l.date) stoppedOn.set(k, l.date);
    }
  const isStopped = (drug: string, since: string) => (stoppedOn.get(drug.toLowerCase()) ?? "") >= since;
  const all: Prescribed[] = [];
  for (const v of record.visits) {
    for (const rx of v.note.plan.rx) {
      if (rx.frequency === "STAT") continue; // a single dose, not a current medicine
      const drug = (rx.generic ?? rx.drugSpoken).trim();
      // No duration (SOS, "continue as before"): current for her reminders' 30 days, but no end date is shown.
      const last = addDays(v.date, courseDays(rx) - 1);
      const until = rx.durationValue != null && rx.durationValue > 0 ? `course to ${labelDate(last)}` : null;
      all.push({
        at: v.date,
        key: drug.toLowerCase(),
        drug,
        last,
        line: line(
          `medicine:${v.id}:${rx.id}`,
          rxText(rx),
          visitSource(v, rx.sourceText, visitChunkId(v.id, `rx:${rx.id}`)),
          {
            detail: [`As of ${labelDate(v.date)}`, v.doctor, until ?? "no duration given"]
              .filter(Boolean)
              .join(" · "),
          },
        ),
      });
    }
  }
  for (const it of record.items) {
    const start = it.extract?.date ?? itemDay(it);
    for (const l of it.extract?.lines ?? []) {
      const m = l.medicine;
      if (l.kind !== "medicine" || !m) continue;
      const text = [m.name, m.strength, m.dose, m.frequency, m.duration ? `for ${m.duration}` : null]
        .filter(Boolean)
        .join(", ");
      all.push({
        at: start,
        key: m.name.trim().toLowerCase(),
        drug: m.name.trim(),
        last: addDays(start, (durationDays(m.duration) ?? 30) - 1),
        line: line(`medicine:${it.id}:${l.id}`, text, itemSource(it, l.text, itemChunkId(it.id, l.id)), {
          detail: `As of ${labelDate(start)}${it.author ? ` · ${it.author}` : ` · ${it.source}`}`,
        }),
      });
    }
  }
  // Newest first (a visit before an item of the same day): the first prescription of a drug stands, whoever
  // wrote it. An older one still running on that day is what it continues or replaces: its other source.
  const latest = new Map<string, Prescribed>();
  for (const p of all.sort((a, b) => b.at.localeCompare(a.at))) {
    const stands = latest.get(p.key);
    if (!stands) latest.set(p.key, p);
    else if (
      p.last >= stands.at &&
      (p.line.visitId !== stands.line.visitId || p.line.itemId !== stands.line.itemId)
    ) {
      const { sourceKey, label, visitId, itemId, quote, date, doctor, chunkId } = p.line;
      stands.line.also.push({ sourceKey, label, visitId, itemId, quote, date, doctor, chunkId });
    }
  }
  return [...latest.values()].filter((p) => p.last >= today && !isStopped(p.drug, p.at)).map((p) => p.line);
}

// ---------------------------------------------------------------- allergies

const ALLERGY_NOISE = new Set(
  "drug drugs allergy allergies allergic to of the a an rash itching reaction swelling hives medicine medicines".split(
    " ",
  ),
);
const allergyWords = (text: string) => new Set(tokens(text).filter((t) => !ALLERGY_NOISE.has(t)));

function allergies(record: RecordView): BriefLine[] {
  const out: { words: Set<string>; line: BriefLine }[] = [];
  const add = (text: string, source: BriefSource, detail: string) => {
    const words = allergyWords(text);
    const same = out.find((x) => [...words].some((w) => x.words.has(w)));
    if (same) {
      if (same.line.visitId !== source.visitId || same.line.quote !== source.quote)
        same.line.also.push(source);
      return;
    }
    out.push({ words, line: line(`allergy:${out.length + 1}`, text, source, { detail }) });
  };
  for (const a of record.patient.allergies) add(a, fileSource(record, a), "On her file");
  for (const v of record.visits)
    for (const a of v.note.mentioned.allergies)
      add(a, visitSource(v, a, visitChunkId(v.id, "mentioned")), `Mentioned ${labelDate(v.date)}`);
  return out.map((x) => x.line);
}

// ---------------------------------------------------------------- key results

function results(record: RecordView): BriefLine[] {
  const dated: { at: string; line: BriefLine }[] = [];
  for (const it of record.items) {
    const day = it.extract?.date ?? itemDay(it);
    for (const l of it.extract?.lines ?? [])
      if (l.kind === "lab_value" || l.kind === "impression")
        dated.push({
          at: day,
          line: line(
            `result:${it.id}:${l.id}`,
            extractLineText(l),
            itemSource(it, l.text, itemChunkId(it.id, l.id)),
            {
              detail: `${labelDate(day)} · ${it.extract?.facility ?? it.source}`,
            },
          ),
        });
  }
  for (const v of record.visits) {
    const notes = v.note.findings.notes?.trim();
    if (notes && testKeysIn(notes).length)
      dated.push({
        at: v.date,
        line: line(`result:${v.id}:findings`, notes, visitSource(v, notes, visitChunkId(v.id, "findings")), {
          detail: `${labelDate(v.date)}${v.doctor ? ` · ${v.doctor}` : ""}`,
        }),
      });
  }
  const out = dated.sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.line);

  // Trends from vitals: up to the last four readings, newest first, each from its visit.
  const trend = (id: string, name: string, read: (v: RecordVisit) => string | null): BriefLine | null => {
    const readings = record.visits.flatMap((v) => {
      const r = read(v);
      return r ? [{ v, r }] : [];
    });
    if (!readings.length) return null;
    const shown = readings.slice(0, 4);
    const sources = shown.map(({ v, r }) => visitSource(v, r, visitChunkId(v.id, "vitals")));
    return line(
      id,
      `${name}: ${shown.map(({ v, r }) => `${r.replace(/^\S+ /, "")} (${labelDate(v.date)})`).join(", ")}`,
      sources[0]!,
      {
        detail: readings.length > 1 ? `${readings.length} readings, newest first` : `One reading`,
        also: sources.slice(1),
      },
    );
  };
  const bp = trend("result:bp", "BP", (v) => {
    const x = v.note.findings.vitals;
    return x.bpSystolic != null && x.bpDiastolic != null ? `BP ${x.bpSystolic}/${x.bpDiastolic} mmHg` : null;
  });
  const sugar = trend("result:sugar", "Blood sugar", (v) => {
    const x = v.note.findings.vitals;
    if (x.sugarMgDl == null) return null;
    const type = x.sugarType === "pp" ? "after food" : x.sugarType;
    return `sugar ${x.sugarMgDl} mg/dL${type ? ` ${type}` : ""}`;
  });
  return [...out, ...(bp ? [bp] : []), ...(sugar ? [sugar] : [])];
}

// ---------------------------------------------------------------- procedure

/** The note line a procedure was found in (diagnosis, advice, referral or findings), as its source. */
function procedureSource(v: RecordVisit, found: PlannedProcedure): BriefSource {
  const n = v.note;
  const dx = n.diagnosis.find((d) => d.text === found.sourceText);
  const adv = n.plan.advice.find((a) => a.text === found.sourceText);
  const ref = n.plan.referral && found.sourceText.startsWith(n.plan.referral.to) ? n.plan.referral : null;
  return dx
    ? visitSource(v, dx.sourceText, visitChunkId(v.id, `dx:${dx.id}`))
    : adv
      ? visitSource(v, adv.sourceText, visitChunkId(v.id, `adv:${adv.id}`))
      : ref
        ? visitSource(v, ref.sourceText, visitChunkId(v.id, "ref"))
        : visitSource(
            v,
            found.sourceText,
            n.findings.notes === found.sourceText ? visitChunkId(v.id, "findings") : null,
          );
}

/**
 * The procedure of the newest visit: one it plans, else one it says was done ("Status post right total knee
 * replacement"), with the newest earlier visit that planned it (the same side, or no side named).
 */
function procedure(record: RecordView): BriefProcedure | null {
  const [v, ...earlier] = record.visits;
  if (!v) return null;
  const planned = plannedProcedures(v.note)[0];
  const done = planned ? undefined : doneProcedures(v.note)[0];
  const found = planned ?? done;
  const p = found ? procedureById(found.id) : null;
  if (!found || !p) return null;
  const sameSide = (x: PlannedProcedure) => !x.side || !found.side || x.side === found.side;
  const plan = done
    ? earlier.flatMap((w) => {
        const x = plannedProcedures(w.note).find((q) => q.id === done.id && sameSide(q));
        return x ? [procedureSource(w, x)] : [];
      })[0]
    : undefined;
  return {
    id: p.id,
    name: p.name,
    side: found.side,
    source: procedureSource(v, found),
    status: done ? "done" : "planned",
    planned: plan ?? null,
  };
}

export type BriefInput = {
  /** YYYY-MM-DD in IST. */
  today: string;
  live?: ReadonlyMap<string, readonly LiveLoop[]>;
  since: BriefSince | null;
  extraction: Brief["extraction"];
};

export function buildBrief(record: RecordView, input: BriefInput): Brief {
  const loops = openLoops(record, { today: input.today, live: input.live });
  return {
    patient: {
      id: record.patient.id,
      name: record.patient.name,
      ageYears: record.patient.ageYears,
      sex: record.patient.sex,
      language: record.patient.language,
    },
    today: input.today,
    problems: problems(record),
    medicines: medicines(record, loops, input.today),
    allergies: allergies(record),
    results: results(record),
    loops,
    since: input.since,
    procedure: procedure(record),
    hiddenCount: record.hiddenCount,
    counts: { visits: record.visits.length, items: record.items.length },
    extraction: input.extraction,
    demo: record.visits.some((v) => v.demo) || record.items.some((i: RecordItem) => i.demo),
  };
}
