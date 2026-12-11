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

export type PlannedProcedure = { id: ProcedureId; side: Side | null; sourceText: string };

/**
 * The procedures a doctor's note names: in the diagnosis, the advice, the referral or the findings notes.
 * Each comes with the note text it was found in, to show as its source (C19). One entry per procedure.
 */
export function plannedProcedures(note: ConsultationNote): PlannedProcedure[] {
  const texts: string[] = [
    ...note.diagnosis.map((d) => d.text),
    ...note.plan.advice.map((a) => a.text),
    ...(note.plan.referral ? [`${note.plan.referral.to} ${note.plan.referral.reason ?? ""}`.trim()] : []),
    ...(note.findings.notes ? [note.findings.notes] : []),
  ];
  const out: PlannedProcedure[] = [];
  for (const text of texts) {
    for (const id of findProcedures(text)) {
      if (out.some((p) => p.id === id)) continue;
      out.push({ id, side: sideIn(text), sourceText: text });
    }
  }
  return out;
}
