import type { LangCode } from "../schemas/api.ts";
import type { ConsultationNote } from "../schemas/note.ts";

/**
 * The procedures Dictora knows by name, shared by P3 (is it covered here?, CH-13) and P5 (patients like this
 * one, CH-15). The list is curated because there is no machine-readable package list
 * (specs/product/p3-pmjay-karnataka.md §6). A procedure that isn't here is "not known yet", never guessed.
 *
 * Detection is by keyword. It finds what a doctor wrote or what she said, and never infers a procedure
 * from a diagnosis (C1).
 */

export type ProcedureId = "tkr" | "thr";
export type Side = "right" | "left" | "both";

export type Procedure = {
  id: ProcedureId;
  /** English name, as a doctor writes it. */
  name: string;
  short: string;
  specialty: "orthopaedics";
  /** Names to show and speak to her. Machine-quality, needs review. */
  names: Record<LangCode, string>;
  /** Matches in English note text and in romanised speech. */
  patterns: RegExp[];
  /** Native-script keyword pairs: a match needs one word from each list (for example knee + replace). */
  spoken: [string[], string[]][];
};

export const PROCEDURES: readonly Procedure[] = [
  {
    id: "tkr",
    name: "Total knee replacement",
    short: "TKR",
    specialty: "orthopaedics",
    names: {
      "hi-IN": "घुटना प्रत्यारोपण (टोटल नी रिप्लेसमेंट)",
      "kn-IN": "ಮೊಣಕಾಲು ಬದಲಿ ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ",
      "ta-IN": "முழங்கால் மூட்டு மாற்று அறுவை சிகிச்சை",
      "te-IN": "మోకాలి మార్పిడి శస్త్రచికిత్స",
      "bn-IN": "হাঁটু প্রতিস্থাপন অস্ত্রোপচার",
      "mr-IN": "गुडघा प्रत्यारोपण शस्त्रक्रिया",
      "en-IN": "Total knee replacement",
    },
    patterns: [
      /\btotal\s+knee\s+(replacement|arthroplasty)\b/i,
      /\bknee\s+(joint\s+)?(replacement|arthroplasty)\b/i,
      /\b(TKR|TKA)s?\b/,
      /\bghutn[ae]\s+(ka\s+)?(replacement|badal|pratyaropan)\b/i,
      /\bmuzhangaal?\s+(maattru|matru|replacement)\b/i,
    ],
    spoken: [
      [
        ["घुटन", "घुटने", "घुटना"],
        ["प्रत्यारोपण", "बदल", "रिप्लेसमेंट"],
      ],
      [
        ["முழங்கால்", "மூட்டு"],
        ["மாற்று", "ரீப்ளேஸ்மென்ட்"],
      ],
      [
        ["ಮೊಣಕಾಲು", "ಮಂಡಿ"],
        ["ಬದಲಿ", "ಬದಲಾವಣೆ", "ರಿಪ್ಲೇಸ್ಮೆಂಟ್"],
      ],
      [
        ["మోకాలి", "మోకాళ్ల"],
        ["మార్పిడి", "రీప్లేస్‌మెంట్"],
      ],
      [["হাঁটু"], ["প্রতিস্থাপন", "রিপ্লেসমেন্ট"]],
      [
        ["गुडघा", "गुडघ्या"],
        ["प्रत्यारोपण", "बदल", "रिप्लेसमेंट"],
      ],
    ],
  },
  {
    id: "thr",
    name: "Total hip replacement",
    short: "THR",
    specialty: "orthopaedics",
    names: {
      "hi-IN": "कूल्हा प्रत्यारोपण (टोटल हिप रिप्लेसमेंट)",
      "kn-IN": "ಸೊಂಟದ ಕೀಲು ಬದಲಿ ಶಸ್ತ್ರಚಿಕಿತ್ಸೆ",
      "ta-IN": "இடுப்பு மூட்டு மாற்று அறுவை சிகிச்சை",
      "te-IN": "తుంటి మార్పిడి శస్త్రచికిత్స",
      "bn-IN": "নিতম্ব প্রতিস্থাপন অস্ত্রোপচার",
      "mr-IN": "खुबा प्रत्यारोपण शस्त्रक्रिया",
      "en-IN": "Total hip replacement",
    },
    patterns: [
      /\btotal\s+hip\s+(replacement|arthroplasty)\b/i,
      /\bhip\s+(joint\s+)?(replacement|arthroplasty)\b/i,
      /\b(THR|THA)s?\b/,
    ],
    spoken: [
      [
        ["कूल्हा", "कूल्हे"],
        ["प्रत्यारोपण", "बदल", "रिप्लेसमेंट"],
      ],
      [["இடுப்பு"], ["மாற்று", "ரீப்ளேஸ்மென்ட்"]],
      [["ಸೊಂಟ"], ["ಬದಲಿ", "ರಿಪ್ಲೇಸ್ಮೆಂಟ್"]],
      [["తుంటి"], ["మార్పిడి", "రీప్లేస్‌మెంట్"]],
      [["নিতম্ব"], ["প্রতিস্থাপন", "রিপ্লেসমেন্ট"]],
      [
        ["खुबा", "खुब्याचे"],
        ["प्रत्यारोपण", "बदल", "रिप्लेसमेंट"],
      ],
    ],
  },
];

export function procedureById(id: string): Procedure | null {
  return PROCEDURES.find((p) => p.id === id) ?? null;
}

/** Every known procedure named in this text (a note line, or what she said or typed), in list order. */
export function findProcedures(text: string): ProcedureId[] {
  if (!text) return [];
  const found: ProcedureId[] = [];
  for (const p of PROCEDURES) {
    const english = p.patterns.some((re) => re.test(text));
    const native = p.spoken.some(
      ([a, b]) => a.some((w) => text.includes(w)) && b.some((w) => text.includes(w)),
    );
    if (english || native) found.push(p.id);
  }
  return found;
}

/** The side named in a line of note text, if exactly one reading is possible. */
export function sideIn(text: string): Side | null {
  if (/\b(bilateral|both|b\/l)\b/i.test(text)) return "both";
  const right = /\b(right|rt\.?)\b/i.test(text);
  const left = /\b(left|lt\.?)\b/i.test(text);
  if (right && left) return "both";
  if (right) return "right";
  if (left) return "left";
  return null;
}

/** A procedure a note names, with the side and the note text it was found in (its source, C19). */
export type PlannedProcedure = { id: ProcedureId; side: Side | null; sourceText: string };

/** Where in a note a text is: "after" plans what follows the operation in the advice, not in a diagnosis. */
type Field = "diagnosis" | "findings" | "advice" | "referral";

/** Up to `n` words, then the end of the text before the procedure (a word never crosses `.`, `;` or `:`). */
const upTo = (n: number) => String.raw`(?:[\s,(-]+[^\s.;:,()]+){0,${n}}[\s,(-]*$`;
/** In any field: "status post", "s/p" or "underwent", up to four words before the procedure. */
const DONE_BEFORE = new RegExp(String.raw`\b(?:status\s+post|s\/p|underwent)${upTo(4)}`, "i");
/** In any field: "done", "performed" or "completed" right after it ("Right TKR done on 28 Nov"; not "to be done"). */
const DONE_AFTER = /^[\s,)-]*(?:(?:was|were|is|has\s+been|had\s+been)\s+)?(?:done|performed|completed)\b/i;
/** In a diagnosis or the findings: "post-op" up to four words before, "post" right before, "after" up to two. */
const POST_OP_BEFORE = new RegExp(
  String.raw`\b(?:post[\s-]?op(?:erative(?:ly)?)?|postoperative(?:ly)?)${upTo(4)}`,
  "i",
);
const POST_BEFORE = /\bpost[\s-]+(?:(?:right|left|bilateral|rt\.?|lt\.?|b\/l)[\s-]+)?$/i;
const AFTER_BEFORE = new RegExp(String.raw`\b(?:after|following)${upTo(2)}`, "i");

/** Where English note text names a procedure: the earliest match of its patterns. */
function englishMatch(p: Procedure, text: string): { start: number; end: number } | null {
  let best: { start: number; end: number } | null = null;
  for (const re of p.patterns) {
    const m = re.exec(text);
    if (m && (!best || m.index < best.start)) best = { start: m.index, end: m.index + m[0].length };
  }
  return best;
}

/**
 * True when the text names the procedure as done, never as a plan: "Status post right total knee replacement",
 * "S/p right TKR", "Right TKR done on 28 Nov"; in a diagnosis or the findings also "Post-op day 5, right TKR",
 * "Post right TKR" and "Stiffness after right TKR". In the advice or a referral, "post-op" and "after" are about
 * what follows a planned operation ("Physiotherapy after the knee replacement"), so only the first kind counts.
 * As written, never inferred (C1).
 */
function namedAsDone(p: Procedure, text: string, field: Field): boolean {
  const at = englishMatch(p, text);
  if (!at) return false;
  const before = text.slice(0, at.start);
  if (DONE_BEFORE.test(before) || DONE_AFTER.test(text.slice(at.end))) return true;
  return (
    (field === "diagnosis" || field === "findings") &&
    (POST_OP_BEFORE.test(before) || POST_BEFORE.test(before) || AFTER_BEFORE.test(before))
  );
}

/** Every procedure each text of the note names (diagnosis, advice, referral, findings notes), planned or done. */
function noted(note: ConsultationNote): (PlannedProcedure & { done: boolean })[] {
  const texts: [Field, string][] = [
    ...note.diagnosis.map((d): [Field, string] => ["diagnosis", d.text]),
    ...note.plan.advice.map((a): [Field, string] => ["advice", a.text]),
    ...(note.plan.referral
      ? [
          ["referral", `${note.plan.referral.to} ${note.plan.referral.reason ?? ""}`.trim()] as [
            Field,
            string,
          ],
        ]
      : []),
    ...(note.findings.notes ? [["findings", note.findings.notes] as [Field, string]] : []),
  ];
  return texts.flatMap(([field, text]) =>
    findProcedures(text).map((id) => ({
      id,
      side: sideIn(text),
      sourceText: text,
      done: namedAsDone(procedureById(id)!, text, field),
    })),
  );
}

const firstEach = (list: PlannedProcedure[]): PlannedProcedure[] =>
  list
    .filter((p, i) => list.findIndex((q) => q.id === p.id) === i)
    .map(({ id, side, sourceText }) => ({ id, side, sourceText }));

/**
 * The procedures a doctor's note plans: named in the diagnosis, the advice, the referral or the findings notes,
 * and not as done (`doneProcedures`). When the note says a procedure was done, its other words on it are about
 * that one ("Physiotherapy after the knee replacement"), unless they name the other side. Each comes with the
 * note text it was found in, to show as its source (C19). One entry per procedure.
 */
export function plannedProcedures(note: ConsultationNote): PlannedProcedure[] {
  const all = noted(note);
  const done = all.filter((p) => p.done);
  return firstEach(
    all.filter((p) => !p.done && !done.some((d) => d.id === p.id && (p.side === null || p.side === d.side))),
  );
}

/** The procedures a doctor's note says were done ("Status post right total knee replacement"). One entry each. */
export function doneProcedures(note: ConsultationNote): PlannedProcedure[] {
  return firstEach(noted(note).filter((p) => p.done));
}
