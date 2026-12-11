import type {
  AdviceItem,
  ConsultationNote,
  FollowUp,
  Investigation,
  Referral,
  RxItem,
} from "../schemas/note.ts";
import type { RecordItemKind, SourceKey } from "../schemas/platform.ts";
import type { RecordSource } from "../schemas/patient.ts";
import { rxInstructionLine } from "../i18n/instructions.ts";
import { normalizeForRules, phraseRe } from "./phrases.ts";

const r = String.raw;

/**
 * Her record as the assistant reads it (CH-12.R3, R4): her confirmed visits and record items, and every line
 * that can be quoted, each with its one source label (C19). Pure; `server/patient/record-data.ts` fills it.
 */

export type RecordVisit = {
  visitId: string;
  /** YYYY-MM-DD. */
  date: string;
  doctorId: string | null;
  doctor: string | null;
  hospitalId: string | null;
  hospital: string | null;
  /** She hid this visit from other hospitals (C18). */
  hidden: boolean;
  diagnoses: Quotable[];
  /** Examination findings and the doctor's notes on them ("X-ray of both knees: severe osteoarthritis"). */
  findings: Quotable[];
  rx: RxItem[];
  advice: AdviceItem[];
  followUp: FollowUp | null;
  referral: Referral | null;
  investigations: Investigation[];
};

/** A line of a note with the doctor's own words. */
export type Quotable = { id: string; text: string; sourceText: string };

export type VisitMeta = Pick<
  RecordVisit,
  "visitId" | "date" | "doctorId" | "doctor" | "hospitalId" | "hospital" | "hidden"
>;

/** A confirmed visit's note, as the assistant reads it. */
export function visitFromNote(meta: VisitMeta, note: ConsultationNote): RecordVisit {
  return {
    ...meta,
    diagnoses: note.diagnosis.map((d) => ({ id: d.id, text: d.text, sourceText: d.sourceText })),
    findings: [
      ...note.findings.exam.map((e) => ({ id: e.id, text: e.finding, sourceText: e.sourceText })),
      ...(note.findings.notes?.trim()
        ? [
            {
              id: `${meta.visitId}-findings`,
              text: note.findings.notes.trim(),
              sourceText: note.findings.notes.trim(),
            },
          ]
        : []),
    ],
    rx: note.plan.rx,
    advice: note.plan.advice,
    followUp: note.plan.followUp,
    referral: note.plan.referral,
    investigations: note.plan.investigations,
  };
}

export type RecordItemLine = {
  itemId: string;
  kind: RecordItemKind;
  title: string;
  date: string | null;
  /** Where it came from (hospital or source), as stored. */
  source: string | null;
  author: string | null;
  text: string;
  hidden: boolean;
};

/** Visits newest first. */
export type RecordData = { visits: RecordVisit[]; items: RecordItemLine[] };

export type RecordLineKind =
  "rx" | "advice" | "follow_up" | "referral" | "investigation" | "diagnosis" | "finding" | "item";

export type RecordLine = {
  kind: RecordLineKind;
  visit: RecordVisit | null;
  item: RecordItemLine | null;
  rx: RxItem | null;
  /** The plan item or record item the line is. */
  itemId: string;
  /** The line in English, as the record has it. */
  text: string;
  /** The words quoted with it: the doctor's own (the item's source text), else the line. */
  quote: string;
  sourceKey: SourceKey;
};

const ITEM_KEY: Record<RecordItemKind, SourceKey> = {
  upload: "ai_read_upload",
  recording: "patient_recording",
  abha: "abha_demo",
  guest_note: "guest_note",
};

/** "Come back after 4 weeks", "after the orthopaedic opinion", as written. */
export function followUpText(fu: FollowUp): string {
  const after =
    fu.afterValue != null && fu.afterUnit ? `Come back after ${fu.afterValue} ${fu.afterUnit}` : "";
  const cond = fu.condition?.trim() ?? "";
  return [after, cond].filter(Boolean).join(", ") || fu.sourceText;
}

const QUOTE_MAX = 240;
export const clip = (s: string): string => (s.length > QUOTE_MAX ? `${s.slice(0, QUOTE_MAX - 1)}…` : s);

/** Every line of her record that can be quoted: visits newest first, then her items. */
export function recordLines(data: RecordData): RecordLine[] {
  const lines: RecordLine[] = [];
  for (const v of data.visits) {
    const at = (
      kind: RecordLineKind,
      item: { id: string; sourceText: string },
      text: string,
      rx: RxItem | null = null,
    ): RecordLine => ({
      kind,
      visit: v,
      item: null,
      rx,
      itemId: item.id,
      text,
      quote: item.sourceText.trim() || text,
      sourceKey: "doctor_confirmed",
    });
    for (const rx of v.rx) lines.push(at("rx", rx, rxInstructionLine(rx, "en-IN"), rx));
    for (const a of v.advice) lines.push(at("advice", a, a.text));
    if (v.followUp) lines.push(at("follow_up", v.followUp, followUpText(v.followUp)));
    if (v.referral)
      lines.push(
        at(
          "referral",
          v.referral,
          [`Referred to ${v.referral.to}`, v.referral.reason].filter(Boolean).join(" "),
        ),
      );
    for (const i of v.investigations)
      lines.push(at("investigation", i, [i.name, i.specifics].filter(Boolean).join(", ")));
    for (const d of v.diagnoses) lines.push(at("diagnosis", d, d.text));
    for (const f of v.findings) lines.push(at("finding", f, f.text));
  }
  for (const it of data.items) {
    const text = it.text.trim();
    if (!text) continue;
    const line = clip(`${it.title}: ${text}`);
    lines.push({
      kind: "item",
      visit: null,
      item: it,
      rx: null,
      itemId: it.itemId,
      text: line,
      quote: line,
      sourceKey: ITEM_KEY[it.kind],
    });
  }
  return lines;
}

/** The line as a source the answer shows (C15, C19). */
export function toSource(line: RecordLine): RecordSource {
  return {
    type: "record",
    sourceKey: line.sourceKey,
    doctor: line.visit?.doctor ?? line.item?.author ?? null,
    hospital: line.visit?.hospital ?? line.item?.source ?? null,
    date: line.visit?.date ?? line.item?.date ?? null,
    quote: clip(line.quote),
    visitId: line.visit?.visitId ?? null,
    itemId: line.itemId,
  };
}

/**
 * May this doctor see the line (C18)? Hidden visits only a doctor of the hospital that made them; hidden items
 * no one but her. `null`: she reads it herself.
 */
export function visibleTo(line: RecordLine, recipient: { hospitalId: string | null } | null): boolean {
  if (!recipient) return true;
  if (line.item?.hidden) return false;
  if (line.visit?.hidden) return !!recipient.hospitalId && recipient.hospitalId === line.visit.hospitalId;
  return true;
}

/** Record words in Indian scripts and typed, with the English terms they appear as in the record. */
const RECORD_WORDS: [RegExp, string[]][] = [
  [
    phraseRe([r`x\s*ray`, "xray"], [r`एक्स\s*रे`, r`எக்ஸ்\s*ரே`, r`ఎక్స్\s*రే`, r`ಎಕ್ಸ್\s*ರೇ`, r`এক্স\s*রে`]),
    ["x ray"],
  ],
  [phraseRe(["hba1c", "a1c"], ["एचबीए1सी", "ஹெச்பிஏ1சி"]), ["hba1c"]],
  [phraseRe([r`exercis\w*`], ["व्यायाम", "कसरत", "உடற்பயிற்சி", "వ్యాయామ", "ವ್ಯಾಯಾಮ", "ব্যায়াম"]), ["exercise"]],
  [phraseRe([r`physio\w*`], ["फिजियो", "फ़िज़ियो", "फिजिओ", "பிசியோ", "ఫిజియో", "ಫಿಸಿಯೋ", "ফিজিও"]), ["physio"]],
  [
    phraseRe([r`operation`, r`surgery`], ["ऑपरेशन", "ஆபரேஷன்", "அறுவை", "ఆపరేషన్", "ಆಪರೇಷನ್", "অপারেশন"]),
    ["surgery", "replacement", "operation"],
  ],
  [phraseRe([r`ortho\w*`, r`bone\s*doctor`], ["हड्डी", "எலும்பு", "ఎముక", "ಮೂಳೆ", "হাড়", "हाड"]), ["ortho"]],
  [phraseRe([r`ankles?`], ["टखन", "கணுக்கால்", "చీలమండ", "ಪಾದದ\\s*ಕೀಲು", "গোড়ালি", "घोट"]), ["ankle"]],
  [
    phraseRe([r`stomach`, r`burning`], ["पेट", "வயிறு", "வயிற்று", "కడుపు", "ಹೊಟ್ಟೆ", "পেট", "पोट"]),
    ["stomach", "burning"],
  ],
  [phraseRe([r`knees?`], ["घुटन", "முழங்கால்", "మోకాలు", "ಮೊಣಕಾಲು", "হাঁটু", "गुडघ"]), ["knee"]],
  [
    phraseRe([r`sugar`, r`diabet\w*`], ["शुगर", "சர்க்கரை", "షుగర్", "ಶುಗರ್", "সুগার"]),
    ["diabet", "hba1c", "glucose"],
  ],
  [phraseRe([r`bp(?![a-z])`, r`blood\s*pressure`], ["बीपी", "பிபி", "బీపీ", "ಬಿಪಿ", "প্রেসার"]), ["hypertension"]],
];

const STOP = new Set(
  (
    "the a an and or of to in on at for with my your her his is are was were be been did does do what when where " +
    "which how why who doctor dr said say tell told about this that it me i you can could should would will " +
    "take taking tablet tablets medicine medicines please kya hai ka ki ke ko se mein enna eppo"
  ).split(" "),
);

/** The record words she said, in any language, as the English terms the record uses: these count double. */
export function recordTerms(text: string, english: string | null): Set<string> {
  const words = new Set<string>();
  for (const src of [text, english ?? ""]) {
    const t = normalizeForRules(src);
    for (const [re, terms] of RECORD_WORDS) if (re.test(t)) for (const w of terms) words.add(w);
  }
  return words;
}

/** Words to look for in the record: her English words, and record words she said in any language. */
export function searchWords(text: string, english: string | null): string[] {
  const words = recordTerms(text, english);
  const typed = normalizeForRules(text);
  for (const src of [english ?? "", /[a-z]/.test(typed) ? typed : ""])
    for (const w of normalizeForRules(src).match(/[a-z][a-z0-9-]{2,}/g) ?? []) if (!STOP.has(w)) words.add(w);
  return [...words];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Lines that share words with the question, best first (then in record order), at most `max`. A term matches
 * at a word's start ("knee" finds "knees"); its words may be apart by spaces ("x ray" finds "X-ray").
 * - A `strong` term (a record word she said) counts 2, a plain word 1. When the best line matches a strong term,
 *   lines that only share a plain word ("test" in "Renal function test") are left out.
 * - The same words from two visits ("Type 2 diabetes mellitus") come once, from the newest.
 */
export function searchLines(
  lines: readonly RecordLine[],
  words: readonly string[],
  max = 3,
  strong: ReadonlySet<string> = new Set(),
): RecordLine[] {
  if (!words.length) return [];
  const res = words.map((w) => ({
    re: new RegExp(`(?<![a-z])${w.split(/\s+/).map(escape).join("\\s*")}`),
    weight: strong.has(w) ? 2 : 1,
  }));
  const scored = lines
    .flatMap((line, i) => {
      const hay = normalizeForRules(`${line.text} ${line.quote}`);
      const score = res.reduce((n, r) => n + (r.re.test(hay) ? r.weight : 0), 0);
      return score > 0 ? [{ line, score, i }] : [];
    })
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const floor = (scored[0]?.score ?? 0) >= 2 ? 2 : 1;
  const seen = new Set<string>();
  const out: RecordLine[] = [];
  for (const s of scored) {
    if (s.score < floor || out.length === max) break;
    const same = `${s.line.kind}:${normalizeForRules(s.line.text)}`;
    if (seen.has(same)) continue;
    seen.add(same);
    out.push(s.line);
  }
  return out;
}
