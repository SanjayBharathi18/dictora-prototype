import type { LangCode } from "../schemas/api.ts";
import type { DurationUnit, RxItem } from "../schemas/note.ts";
import type { RecordSource } from "../schemas/patient.ts";
import { adviceText, rxInstructionLine } from "../i18n/instructions.ts";
import { t } from "../i18n/t.ts";
import { labelDate, sourceLabel } from "../record/provenance.ts";
import { courseDays } from "./reminders.ts";
import { hasMedicine, rxMatches, type MedicineTerms } from "./drug-classes.ts";
import { normalizeForRules, phraseRe } from "./phrases.ts";
import {
  recordLines,
  recordTerms,
  searchLines,
  searchWords,
  toSource,
  visibleTo,
  type RecordData,
  type RecordLine,
  type RecordVisit,
} from "./record-lines.ts";

/**
 * Answers from her record without an AI (CH-12.R3, rules mode): fixed sentences in her language (`p2.say.*`)
 * around the record's own lines, each with its source (C15, C19). A medicine is rendered with the same words
 * as her printed instructions (`rxInstructionLine`); a doctor's advice and a follow-up condition are quoted as
 * written. Nothing here invents a dose, a date or a word of advice. Also: who a treatment question goes to,
 * and which lines of her record go with it (R4).
 */

export type TemplateKind = "medicines" | "next_visit" | "lines" | "nothing";

export type TemplateAnswer = {
  kind: TemplateKind;
  /** The reply in her language, one line each. */
  text: string;
  /** The same reply in English (for her doctor, the thread, and the translation checks). */
  english: string;
  sources: RecordSource[];
  /** The prescription rows the reply names. */
  rx: RxItem[];
};

const r = String.raw;
const DAY_MS = 86_400_000;
const UNIT_DAYS: Record<DurationUnit, number> = { days: 1, weeks: 7, months: 30 };

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day.slice(0, 10)}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** One medicine across visits: its generic name, else as the doctor said it. */
const rxKey = (rx: Pick<RxItem, "generic" | "drugSpoken">) =>
  (rx.generic ?? rx.drugSpoken).trim().toLowerCase();

/** The text names one of the medicines asked about (advice such as "Stop diclofenac"). */
const names = (text: string, terms: MedicineTerms) => rxMatches({ drugSpoken: text }, terms);

const STOP_ADVICE = /(?<![a-z])(?:stop|avoid|do not take|dont take|discontinue|no more)(?![a-z])/;

/** A line in two languages: hers and English. */
type Said = { lang: string; en: string };
const say = (key: string, lang: LangCode, vars: Record<string, string> = {}): Said => ({
  lang: t(key, lang, vars),
  en: t(key, "en-IN", vars),
});

function doctorOf(v: RecordVisit, lang: LangCode): string {
  return v.doctor?.trim() || t("label.a_doctor", lang);
}

function answer(kind: TemplateKind, said: Said[], lines: RecordLine[], rx: RxItem[] = []): TemplateAnswer {
  const seen = new Set<string>();
  const sources = lines
    .map(toSource)
    .filter((s) => (seen.has(`${s.visitId}|${s.itemId}`) ? false : seen.add(`${s.visitId}|${s.itemId}`)));
  return {
    kind,
    text: said.map((s) => s.lang).join("\n"),
    english: said.map((s) => s.en).join("\n"),
    sources,
    rx,
  };
}

/** A visit's line, as `recordLines` makes it, for the source of something read from the visit. */
function lineOf(lines: readonly RecordLine[], v: RecordVisit, itemId: string): RecordLine | undefined {
  return lines.find((l) => l.visit?.visitId === v.visitId && l.itemId === itemId);
}

// ---------------------------------------------------------------- medicines

/** The last day of a course with a set duration, or null (no duration: no end to say). */
function courseLastDay(rx: RxItem, visitDate: string): string | null {
  if (rx.durationValue == null || !rx.durationUnit) return null;
  return addDays(visitDate, courseDays(rx) - 1);
}

/**
 * Her prescription rows for the medicine she named (by name or by class), the newest prescription of each,
 * grouped by visit under "From Dr X's prescription, date:", with a note when the course has ended; then the
 * doctor's advice that names it ("Stop diclofenac…"), quoted. Null when her record has neither.
 */
export function medicineAnswer(
  terms: MedicineTerms,
  data: RecordData,
  lang: LangCode,
  today: string,
): TemplateAnswer | null {
  if (!hasMedicine(terms)) return null;
  const all = recordLines(data);
  const taken = new Set<string>();
  const groups: { visit: RecordVisit; rx: RxItem[] }[] = [];
  for (const v of data.visits) {
    const picked = v.rx.filter((rx) => rxMatches(rx, terms) && !taken.has(rxKey(rx)));
    for (const rx of picked) taken.add(rxKey(rx));
    if (picked.length) groups.push({ visit: v, rx: picked });
  }
  const advice = data.visits
    .flatMap((v) => v.advice.filter((a) => names(a.text, terms)).map((a) => ({ visit: v, a })))
    .slice(0, 2);
  if (!groups.length && !advice.length) return null;

  const said: Said[] = [];
  const lines: RecordLine[] = [];
  for (const { visit: v, rx } of groups) {
    const date = { lang: labelDate(v.date, lang), en: labelDate(v.date, "en-IN") };
    said.push(
      v.doctor?.trim()
        ? {
            lang: t("p2.say.fromPrescription", lang, { doctor: v.doctor.trim(), date: date.lang }),
            en: t("p2.say.fromPrescription", "en-IN", { doctor: v.doctor.trim(), date: date.en }),
          }
        : {
            lang: t("p2.say.fromYourPrescription", lang, { date: date.lang }),
            en: t("p2.say.fromYourPrescription", "en-IN", { date: date.en }),
          },
    );
    for (const row of rx) {
      said.push({ lang: rxInstructionLine(row, lang), en: rxInstructionLine(row, "en-IN") });
      const last = courseLastDay(row, v.date);
      if (last && last < today)
        said.push({
          lang: t("p2.say.courseEnded", lang, { date: labelDate(last, lang) }),
          en: t("p2.say.courseEnded", "en-IN", { date: labelDate(last, "en-IN") }),
        });
      const line = lineOf(all, v, row.id);
      if (line) lines.push(line);
    }
  }
  for (const { visit: v, a } of advice) {
    const head = {
      lang: t("p2.say.doctorWrote", lang, { doctor: doctorOf(v, lang), date: labelDate(v.date, lang) }),
      en: t("p2.say.doctorWrote", "en-IN", {
        doctor: doctorOf(v, "en-IN"),
        date: labelDate(v.date, "en-IN"),
      }),
    };
    said.push({ lang: `${head.lang} “${adviceText(a.text, lang)}”`, en: `${head.en} “${a.text}”` });
    const line = lineOf(all, v, a.id);
    if (line) lines.push(line);
  }
  return answer(
    "medicines",
    said,
    lines,
    groups.flatMap((g) => g.rx),
  );
}

// ---------------------------------------------------------------- next visit

const NEXT_VISIT = phraseRe(
  [
    r`next\s*(?:visit|appointment|check\s*up|checkup|follow\s*up|review|consultation|date)`,
    r`follow\s*up`,
    r`come\s*(?:back|again)`,
    r`visit\s*again`,
    r`see\s*(?:the\s*|my\s*)?doctor\s*again`,
    r`when\s*(?:should|do|must|shall|can)\s*i\s*(?:come|go|visit|see)`,
    r`agli\s*(?:baar|bar|visit|mulakat)`,
    r`dobara\s*kab`,
    r`phir\s*(?:se\s*)?kab\s*aa`,
    r`kab\s*aana`,
    r`adutha\s*(?:murai|visit|thadava)`,
    r`(?:marupadi|thirumba|thirupi)\s*(?:eppo|eppa)`,
    r`(?:eppo|eppa)\s*(?:varanum|vara\s*venum|varanuma|varalam)`,
    r`malli\s*eppudu\s*ra`,
    r`mundina\s*(?:bheti|sala|baari)`,
    r`matte\s*yavaga\s*bara`,
    r`porer\s*(?:bar|visit|dekha)`,
    r`abar\s*kobe\s*as`,
    r`pudhchi\s*(?:bhet|vel|tarikh)`,
    r`punha\s*kadhi\s*ya`,
  ],
  [
    r`अगली\s*(?:बार|मुलाकात|मुलाक़ात|विज़िट|विजिट|जांच|जाँच)`,
    r`दोबारा\s*कब`,
    r`फिर\s*(?:से\s*)?कब\s*आ`,
    r`कब\s*आना`,
    r`அடுத்த\s*(?:முறை|வருகை|விசிட்|செக்கப்|தடவை)`,
    r`(?:மறுபடி|திரும்ப)\S*\s*எப்ப`,
    r`எப்\S*\s*(?:வரணும்|வரனும்|வரலாம்|வர\s*வேண்டும்|வர\s*வேணும்)`,
    r`మళ్ళీ\s*ఎప్పుడు\s*రా`,
    r`మళ్లీ\s*ఎప్పుడు\s*రా`,
    r`తదుపరి\s*(?:సందర్శన|విజిట్|అపాయింట్‌మెంట్)`,
    r`ಮುಂದಿನ\s*(?:ಭೇಟಿ|ಸಲ|ಬಾರಿ)`,
    r`ಮತ್ತೆ\s*ಯಾವಾಗ\s*ಬರ`,
    r`পরের\s*(?:বার|ভিজিট|দেখা|সাক্ষাৎ)`,
    r`আবার\s*কবে\s*আস`,
    r`पुढची\s*(?:भेट|वेळ|तारीख)`,
    r`पुन्हा\s*कधी\s*य`,
  ],
);

/** "When is my next visit?", "அடுத்த முறை எப்போது வர வேண்டும்?", "agli baar kab aana hai?". */
export function isNextVisitQuestion(text: string): boolean {
  return NEXT_VISIT.test(normalizeForRules(text));
}

/** What a visit's follow-up says, in her language and in English; empty when it says nothing usable. */
function followUpSaid(v: RecordVisit, lang: LangCode, today: string): Said[] {
  const fu = v.followUp;
  if (!fu) return [];
  const out: Said[] = [];
  const cond = fu.condition?.trim() ?? "";
  if (fu.afterValue != null && fu.afterUnit) {
    const due = addDays(v.date, Math.round(fu.afterValue * UNIT_DAYS[fu.afterUnit]));
    const key = due >= today ? "p2.say.nextVisitDate" : "p2.say.nextVisitWas";
    out.push({
      lang: t(key, lang, { doctor: doctorOf(v, lang), date: labelDate(due, lang) }),
      en: t(key, "en-IN", { doctor: doctorOf(v, "en-IN"), date: labelDate(due, "en-IN") }),
    });
    if (cond) out.push({ lang: `“${cond}”`, en: `“${cond}”` });
  } else if (cond) {
    out.push({
      lang: t("p2.say.nextVisitWhen", lang, { doctor: doctorOf(v, lang), condition: cond }),
      en: t("p2.say.nextVisitWhen", "en-IN", { doctor: doctorOf(v, "en-IN"), condition: cond }),
    });
  }
  return out;
}

/**
 * When to see each doctor again: for each doctor, the follow-up of their latest visit (a newer visit to the
 * same doctor replaces it), newest first, at most two. Null when her latest visits set none.
 */
export function nextVisitAnswer(data: RecordData, lang: LangCode, today: string): TemplateAnswer | null {
  const all = recordLines(data);
  const doctors = new Set<string>();
  const said: Said[] = [];
  const lines: RecordLine[] = [];
  for (const v of data.visits) {
    const who = v.doctorId ?? v.doctor ?? v.visitId;
    if (doctors.has(who)) continue;
    doctors.add(who);
    const s = followUpSaid(v, lang, today);
    if (!s.length || !v.followUp) continue;
    said.push(...s);
    const line = lineOf(all, v, v.followUp.id);
    if (line) lines.push(line);
    if (lines.length === 2) break;
  }
  return said.length ? answer("next_visit", said, lines) : null;
}

// ---------------------------------------------------------------- matching lines

/** One line of her record as she reads it: medicines and follow-ups in her words, the rest as written. */
function lineSaid(line: RecordLine, lang: LangCode, today: string): Said {
  if (line.kind === "rx" && line.rx) return { lang: rxInstructionLine(line.rx, lang), en: line.text };
  if (line.kind === "advice") return { lang: `“${adviceText(line.text, lang)}”`, en: `“${line.text}”` };
  if (line.kind === "investigation")
    return {
      lang: t("p2.say.testOrdered", lang, { test: line.text }),
      en: t("p2.say.testOrdered", "en-IN", { test: line.text }),
    };
  if (line.kind === "follow_up" && line.visit) {
    const s = followUpSaid(line.visit, lang, today);
    if (s.length) return { lang: s.map((x) => x.lang).join(" "), en: s.map((x) => x.en).join(" ") };
  }
  if (line.kind === "item") {
    const meta = { doctor: line.item?.author, hospital: line.item?.source, date: line.item?.date };
    return {
      lang: t("p2.say.notCheckedQuote", lang, {
        label: sourceLabel(line.sourceKey, meta, lang).text,
        text: line.text,
      }),
      en: t("p2.say.notCheckedQuote", "en-IN", {
        label: sourceLabel(line.sourceKey, meta, "en-IN").text,
        text: line.text,
      }),
    };
  }
  return { lang: `“${line.text}”`, en: `“${line.text}”` };
}

/**
 * The lines of her record that share words with the question (at most three), under "Here is what your record
 * says:". Uploads and recordings keep their "not checked by a doctor" label in the text itself.
 */
export function linesAnswer(
  text: string,
  english: string | null,
  data: RecordData,
  lang: LangCode,
  today: string,
): TemplateAnswer | null {
  const hits = searchLines(recordLines(data), searchWords(text, english), 3, recordTerms(text, english));
  if (!hits.length) return null;
  const said = [say("p2.say.recordSays", lang), ...hits.map((l) => lineSaid(l, lang, today))];
  return answer(
    "lines",
    said,
    hits,
    hits.flatMap((l) => (l.rx ? [l.rx] : [])),
  );
}

/** "I could not find this in your record. Shall I send your question to Dr X?" */
export function nothingAnswer(lang: LangCode, doctor: string | null): TemplateAnswer {
  const said = [
    say("p2.say.notFound", lang),
    doctor ? say("p2.say.offerForward", lang, { doctor }) : say("p2.say.offerForwardNoDoctor", lang),
  ];
  return answer("nothing", said, []);
}

/**
 * The rules-mode answer to a record question: the next visit, else her medicine, else matching lines, else
 * "not in your record" with the offer to send it to her doctor.
 */
export function templateAnswer(q: {
  text: string;
  english: string | null;
  terms: MedicineTerms;
  data: RecordData;
  lang: LangCode;
  today: string;
}): TemplateAnswer {
  const asksNext = isNextVisitQuestion(q.text) || (!!q.english && isNextVisitQuestion(q.english));
  return (
    (asksNext ? nextVisitAnswer(q.data, q.lang, q.today) : null) ??
    medicineAnswer(q.terms, q.data, q.lang, q.today) ??
    linesAnswer(q.text, q.english, q.data, q.lang, q.today) ??
    nothingAnswer(q.lang, forwardTarget(q.terms, q.data)?.doctor ?? null)
  );
}

// ---------------------------------------------------------------- treatment questions (C16)

/**
 * Who a question goes to: the doctor of her latest confirmed visit whose prescription or advice names the
 * medicine she asked about (by name or class), else the doctor of her latest visit. Null without a visit that
 * has a doctor.
 */
export function forwardTarget(terms: MedicineTerms, data: RecordData): RecordVisit | null {
  const withDoctor = data.visits.filter((v) => v.doctorId);
  if (hasMedicine(terms)) {
    const named = withDoctor.find(
      (v) => v.rx.some((rx) => rxMatches(rx, terms)) || v.advice.some((a) => names(a.text, terms)),
    );
    if (named) return named;
  }
  return withDoctor[0] ?? null;
}

/**
 * The lines of her record that go with a forwarded question, as sources: advice that stops the medicine first
 * (the August "Stop diclofenac"), then other advice naming it, then its latest prescription rows; for a
 * question that names no medicine, the lines that share its words. Only what the doctor may see (C18); at
 * most `max`.
 */
export function treatmentQuotes(q: {
  text: string;
  english: string | null;
  terms: MedicineTerms;
  data: RecordData;
  recipient: { hospitalId: string | null } | null;
  max?: number;
}): RecordSource[] {
  const lines = recordLines(q.data).filter((l) => visibleTo(l, q.recipient));
  const out: RecordLine[] = [];
  if (hasMedicine(q.terms)) {
    const advice = lines.filter((l) => l.kind === "advice" && names(l.text, q.terms));
    const stops = advice.filter((l) => STOP_ADVICE.test(normalizeForRules(l.text)));
    out.push(...stops, ...advice.filter((l) => !stops.includes(l)));
    const taken = new Set<string>();
    for (const l of lines)
      if (l.kind === "rx" && l.rx && rxMatches(l.rx, q.terms) && !taken.has(rxKey(l.rx))) {
        taken.add(rxKey(l.rx));
        out.push(l);
      }
  } else out.push(...searchLines(lines, searchWords(q.text, q.english), 2, recordTerms(q.text, q.english)));
  return out.slice(0, q.max ?? 3).map(toSource);
}
