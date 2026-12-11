import type { ConsultationNote } from "../schemas/note.ts";
import type { SourceLabel } from "../schemas/platform.ts";
import type { RecordExtract } from "../schemas/record-extract.ts";
import type { FeatureRow } from "../schemas/similar.ts";
import { sideIn, type ProcedureId, type Side } from "../record/procedures.ts";
import { describe, EXPLAIN_ORDER, type Joint } from "./explain.ts";
import {
  ageBand,
  bmiBand,
  bmiOf,
  hba1cBand,
  type FeatureName,
  type Features,
  type KlGrade,
  type Sex,
} from "./similarity.ts";

/**
 * Her clinical picture for P5 (R1), read from her record, each detail with where it came from (C19):
 *
 *   age, sex            her profile
 *   condition (ICD-10)  a diagnosis her doctor confirmed, or a report's impression ("OA right knee" → M17)
 *   side                the planned procedure's, else the diagnosis's, else the report's
 *   KL grade            "KL grade IV", "K-L 3", "Kellgren–Lawrence grade III" in a report or note
 *   diabetes, BP        a diagnosis or a long-term condition said in words; never a medicine or a reading
 *   BMI                 weight and height in a visit's vitals, or "BMI 31" in a note or report
 *   HbA1c               a lab result with its value; "Get an HbA1c done in 3 months" is not a result
 *
 * Sources are read in order: confirmed visits (newest first), then record items (newest first), then her
 * profile; the first that says it wins. Unknown stays unknown (null): it never counts as "no". Medicines are
 * never read (C1, C20): prescriptions, medicine lines and "current medicines" are skipped. Which visits and
 * items are passed in is the caller's choice: doctors never get hidden ones.
 */

export type FeatureSource = {
  kind: "profile" | "record";
  label: SourceLabel | null;
  /** The words of her record it was read from. */
  quote: string | null;
};

export type HerRecord = {
  ageYears: number | null;
  sex: Sex | null;
  /** Long-term conditions on her profile, as entered ("Type 2 diabetes"). */
  chronic: readonly string[];
  /** Her confirmed visits this viewer may see, newest first, each with its source label. */
  visits: readonly { label: SourceLabel; note: ConsultationNote }[];
  /** Her record items this viewer may see, newest first, each with its source label. */
  items: readonly { label: SourceLabel; title: string; extract: RecordExtract | null; text: string | null }[];
};

/** The procedure P5 compares on, as planned in her notes or chosen by the doctor. */
export type PlannedFor = {
  id: ProcedureId;
  side: Side | null;
  sourceText: string | null;
  label: SourceLabel | null;
};

export type HerFeatures = { features: Features; sources: Record<FeatureName, FeatureSource | null> };

/** One piece of her record, as text, with what it is. */
type Snippet = {
  text: string;
  role: "dx" | "chronic" | "finding" | "lab" | "free";
  source: FeatureSource;
  /** The report it is in (its title), to tell a knee X-ray from a hip X-ray. */
  context: string;
  side: Side | null;
  test: string | null;
  value: string | null;
};

const QUOTE_MAX = 200;
const quote = (s: string) => (s.length > QUOTE_MAX ? `${s.slice(0, QUOTE_MAX - 1)}…` : s);

/** A line of free text that is a prescription: never read. */
const RX_LINE =
  /\b(tab|tabs|tablet|cap|caps|capsule|inj|injection|syp|syrup|ointment|drops)\b\.?|\b\d+\s*(mg|mcg|ml)\b/i;

function snippets(r: HerRecord): Snippet[] {
  const out: Snippet[] = [];
  const add = (text: string, role: Snippet["role"], source: FeatureSource, more: Partial<Snippet> = {}) => {
    if (text.trim())
      out.push({
        text: text.trim(),
        role,
        source,
        context: "",
        side: null,
        test: null,
        value: null,
        ...more,
      });
  };
  for (const v of r.visits) {
    const source = (text: string): FeatureSource => ({ kind: "record", label: v.label, quote: quote(text) });
    const n = v.note;
    for (const d of n.diagnosis)
      if (d.kind === "final" || d.kind === "provisional") add(d.text, "dx", source(d.text));
    for (const c of n.mentioned.chronic) add(c, "chronic", source(c));
    if (n.findings.notes) add(n.findings.notes, "finding", source(n.findings.notes));
    for (const e of n.findings.exam) add(e.finding, "finding", source(e.finding));
  }
  for (const it of r.items) {
    const source = (text: string): FeatureSource => ({ kind: "record", label: it.label, quote: quote(text) });
    if (it.extract) {
      for (const l of it.extract.lines) {
        if (l.kind === "medicine" || l.medicine) continue;
        const role =
          l.kind === "lab_value"
            ? "lab"
            : l.kind === "impression" || l.kind === "diagnosis"
              ? "dx"
              : "finding";
        add(l.text, role, source(l.text), {
          context: `${it.extract.title} ${it.title}`,
          side: l.side,
          test: l.test,
          value: l.value,
        });
      }
    } else if (it.text) {
      for (const line of it.text.split(/\n+|(?<=[.;])\s+/))
        if (!RX_LINE.test(line)) add(line, "free", source(line), { context: it.title });
    }
  }
  for (const c of r.chronic) add(c, "chronic", { kind: "profile", label: null, quote: quote(c) });
  return out;
}

// --- Conditions

const KNEE = /\bknees?\b/i;
const HIP = /\bhips?\b/i;
const OA = /\b(osteo-?arthritis|osteoarthrosis|degenerative joint disease)\b|\bOA\b/i;

/** Negated or uncertain: "no evidence of", "ruled out", "?", "suspected". */
const NEGATED =
  /\b(no|not|without|negative for|ruled out|rule out|r\/o|denies|suspected|query|possible)\b|\?/i;

/** The ICD-10 group of a condition a knee or hip replacement is done for, said in this text. */
export function dxGroupIn(text: string): string | null {
  const code = /\b(M1[67]|M0[56]|M87|M19)(?:\.\d+)?\b/.exec(text);
  if (code) return code[1] === "M05" ? "M06" : code[1]!;
  const before = (re: RegExp) => {
    const m = re.exec(text);
    return m ? text.slice(Math.max(0, m.index - 24), m.index) : null;
  };
  const neg = (re: RegExp) => {
    const b = before(re);
    return b === null || NEGATED.test(b);
  };
  if (/\brheumatoid arthritis\b/i.test(text) && !neg(/\brheumatoid arthritis\b/i)) return "M06";
  if (
    /\b(avascular necrosis|osteonecrosis)\b|\bAVN\b/i.test(text) &&
    !neg(/\b(avascular|osteonecrosis|AVN)\b/i)
  )
    return "M87";
  if (/\bgonarthrosis\b/i.test(text)) return "M17";
  if (/\bcoxarthrosis\b/i.test(text)) return "M16";
  if (OA.test(text) && !neg(OA)) {
    const knee = KNEE.test(text);
    const hip = HIP.test(text);
    if (knee && !hip) return "M17";
    if (hip && !knee) return "M16";
    return "M19";
  }
  return null;
}

/** The groups that fit each procedure, best first: a knee OA for a knee replacement, and so on. */
const DX_ORDER: Record<ProcedureId, readonly string[]> = {
  tkr: ["M17", "M06", "M87", "M19", "M16"],
  thr: ["M16", "M87", "M06", "M19", "M17"],
};

const NOT_DIABETES = /\bpre-?diabet|\bgestational\b|\binsipidus\b/i;
const DIABETES = /\b(diabetes|diabetic|NIDDM|IDDM)\b|\bT[12]\s?DM\b|\bDM(?:\s?(?:type\s?)?(?:2|II|1|I))?\b/;
const NO_DIABETES =
  /\b(non-?diabetic|not (?:a )?(?:known )?diabetic|no (?:h\/o |history of |known )?(?:diabetes|DM)\b|denies diabetes)/i;
/** Said just before a condition, it is not established: "?DM", "suspected hypertension". */
const UNSURE = /(\?|\b(suspected|query|possible|probable|rule out|r\/o))$/i;
const OTHER_HTN = /\b(pulmonary|portal|intracranial|ocular|gestational)\s+hypertension\b/i;
const HTN = /\b(hypertension|hypertensive|high blood pressure|high BP)\b|\bHTN\b/i;
const NO_HTN =
  /\b(normotensive|non-?hypertensive|not hypertensive|no (?:h\/o |history of |known )?(?:hypertension|HTN)\b|denies hypertension)/i;

/** True when the text says she has diabetes, false when it says she doesn't, else null. */
export function diabetesIn(text: string): boolean | null {
  if (NO_DIABETES.test(text)) return false;
  if (NOT_DIABETES.test(text)) return null;
  const m = DIABETES.exec(text) ?? /\bdiabet/i.exec(text);
  return m && !UNSURE.test(text.slice(0, m.index).trimEnd()) ? true : null;
}

/** True when the text says she has high blood pressure, false when it says she doesn't, else null. */
export function hypertensionIn(text: string): boolean | null {
  if (NO_HTN.test(text)) return false;
  const cleaned = text.replace(OTHER_HTN, "");
  const m = HTN.exec(cleaned);
  return m && !UNSURE.test(cleaned.slice(0, m.index).trimEnd()) ? true : null;
}

// --- Numbers

const ROMAN: Record<string, KlGrade> = { "0": 0, "1": 1, "2": 2, "3": 3, "4": 4, I: 1, II: 2, III: 3, IV: 4 };
const KL_RE =
  /\b(?:KL|K-L|K\/L|Kellgren[\s-]*(?:and[\s-]*|&\s*)?Lawrence)(?:\s*grade)?\s*[:\-–]?\s*(IV|III|II|I|[0-4])\b/gi;

const sideWord = (s: string): Side | null => {
  const right = /\b(right|rt)\b/i.test(s);
  const left = /\b(left|lt)\b/i.test(s);
  return right === left ? null : right ? "right" : "left";
};

/**
 * The Kellgren–Lawrence grade in this text. With a grade per knee ("Right knee KL IV; left knee KL II"), the
 * one for her side, else the worse one.
 */
export function klIn(text: string, side: Side | null = null): KlGrade | null {
  const parts = text.replace(/\bgr\.\s*/gi, "grade ").split(/[;,\n]|\.(?=\s|$)/);
  const found = parts.flatMap((part, i) =>
    [...part.matchAll(KL_RE)].map((m) => ({
      grade: ROMAN[m[1]!.toUpperCase()]!,
      side: sideWord(part) ?? sideWord(parts[i - 1] ?? ""),
    })),
  );
  if (!found.length) return null;
  const mine = new Set(found.filter((f) => side && f.side === side).map((f) => f.grade));
  if (found.length === 1) return found[0]!.grade;
  if (mine.size === 1) return [...mine][0]!;
  return Math.max(...found.map((f) => f.grade)) as KlGrade;
}

const HBA1C_TERM = /\b(?:HbA1c|A1c|glyc(?:osyl)?ated\s+ha?emoglobin)\b/i;
const TIME_AFTER = /^\s*(?:months?|mo\b|weeks?|wks?|days?|years?|yrs?|times|x\b)/i;

/** An HbA1c result (%) in this text: the term, then its value. "HbA1c in 3 months" has none. */
export function hba1cIn(text: string): number | null {
  const m = HBA1C_TERM.exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 32);
  const n =
    /^[\s:=\-–(]*(?:(?:level|value|result|was|is|of|now|at|reported)\s*[:=]?\s*)*(\d{1,2}(?:\.\d{1,2})?)/i.exec(
      rest,
    );
  if (!n || TIME_AFTER.test(rest.slice(n[0].length))) return null;
  const v = Number(n[1]);
  return v >= 3 && v <= 20 ? v : null;
}

/** "BMI 31.2", "BMI: 27" in this text. */
export function bmiIn(text: string): number | null {
  const m = /\bBMI\b\s*(?:of|is|was|[:=\-–])?\s*(\d{2}(?:\.\d{1,2})?)/i.exec(text);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 10 && v <= 80 ? v : null;
}

// --- Her features

/** Does this report fit the joint: it names it, or at least names no other joint. */
function fitsJoint(s: Snippet, joint: Joint): boolean {
  const own = joint === "knee" ? KNEE : HIP;
  const other = joint === "knee" ? HIP : KNEE;
  const where = `${s.text} ${s.context}`;
  return own.test(where) || !other.test(where);
}

export function herFeatures(r: HerRecord, procedure: PlannedFor | null): HerFeatures {
  const all = snippets(r);
  const joint: Joint = procedure?.id === "thr" ? "hip" : "knee";
  const profile: FeatureSource = { kind: "profile", label: null, quote: null };
  const sources: Record<FeatureName, FeatureSource | null> = {
    ageBand: null,
    sex: null,
    dxGroup: null,
    side: null,
    kl: null,
    diabetes: null,
    hypertension: null,
    bmiBand: null,
    hba1cBand: null,
  };
  const f: Features = {
    ageBand: ageBand(r.ageYears),
    sex: r.sex,
    dxGroup: null,
    side: null,
    kl: null,
    diabetes: null,
    hypertension: null,
    bmiBand: null,
    hba1cBand: null,
  };
  if (f.ageBand) sources.ageBand = profile;
  if (f.sex) sources.sex = profile;

  // The condition: the best fit for the procedure, from the first source that says it.
  const dx = all
    .filter((s) => s.role === "dx" || s.role === "free")
    .map((s) => ({ s, group: dxGroupIn(s.text) }));
  for (const group of DX_ORDER[procedure?.id ?? "tkr"]) {
    const hit = dx.find((x) => x.group === group);
    if (hit) {
      f.dxGroup = group;
      sources.dxGroup = hit.s.source;
      break;
    }
  }

  // The side: the procedure's, else the condition's, else a report's.
  if (procedure?.side) {
    f.side = procedure.side;
    sources.side = { kind: "record", label: procedure.label, quote: procedure.sourceText };
  } else {
    const dxHit = dx.find((x) => x.group === f.dxGroup && f.dxGroup !== null);
    const fromDx = dxHit ? (dxHit.s.side ?? sideIn(dxHit.s.text)) : null;
    if (dxHit && fromDx) {
      f.side = fromDx;
      sources.side = dxHit.s.source;
    } else {
      const report = all.find(
        (s) =>
          (s.role === "dx" || s.role === "finding") && fitsJoint(s, joint) && dxGroupIn(s.text) && s.side,
      );
      if (report?.side) {
        f.side = report.side;
        sources.side = report.source;
      }
    }
  }

  for (const s of all) {
    if (f.kl === null && s.role !== "lab" && fitsJoint(s, joint)) {
      const kl = klIn(s.text, f.side);
      if (kl !== null) [f.kl, sources.kl] = [kl, s.source];
    }
    if (f.diabetes === null && s.role !== "lab") {
      const v = diabetesIn(s.text);
      if (v !== null) [f.diabetes, sources.diabetes] = [v, s.source];
    }
    if (f.hypertension === null && s.role !== "lab") {
      const v = hypertensionIn(s.text);
      if (v !== null) [f.hypertension, sources.hypertension] = [v, s.source];
    }
    if (f.hba1cBand === null) {
      const v =
        s.role === "lab" && s.test && HBA1C_TERM.test(s.test) && s.value
          ? hba1cIn(`HbA1c ${s.value}`)
          : hba1cIn(s.text);
      const band = hba1cBand(v);
      if (band) [f.hba1cBand, sources.hba1cBand] = [band, s.source];
    }
    if (f.bmiBand === null) {
      const v =
        s.role === "lab" && s.test && /\bBMI\b/i.test(s.test) && s.value
          ? bmiIn(`BMI ${s.value}`)
          : bmiIn(s.text);
      const band = bmiBand(v);
      if (band) [f.bmiBand, sources.bmiBand] = [band, s.source];
    }
  }

  // BMI from a visit's weight and height comes before a BMI written anywhere else.
  for (const v of r.visits) {
    const { weightKg, heightCm } = v.note.findings.vitals;
    const band = bmiBand(bmiOf(weightKg, heightCm));
    if (band) {
      f.bmiBand = band;
      sources.bmiBand = { kind: "record", label: v.label, quote: `${weightKg} kg, ${heightCm} cm` };
      break;
    }
  }
  return { features: f, sources };
}

/** Her compared details for the screen: value, phrase and source, in the order cases are explained. */
export function featureRows(h: HerFeatures, joint: Joint): FeatureRow[] {
  return EXPLAIN_ORDER.map((name) => ({
    feature: name,
    value: h.features[name],
    phrase: describe(h.features, name, joint),
    source: h.features[name] === null ? null : h.sources[name],
  }));
}
