import type { EmergencyKind } from "../schemas/patient.ts";
import { normalizeForRules, phraseRe } from "./phrases.ts";
import { LEG_SWELLING, NATIVE, ROMAN, type Listed } from "./emergency-data.ts";

export { normalizeForRules };

/**
 * Emergency rules (CH-12.R1, C17, P2.8). Every question she asks is checked here first, before any AI or
 * translation runs. A match gets one fixed reply ("go to the nearest hospital now or call 108") and an
 * alert to her doctors; nothing else answers.
 *
 * The phrase lists cover the 7 languages in their own script and typed in English letters (Hinglish,
 * Tanglish, …), because people mix them. Every language's list runs on every question, whatever language
 * the app is in. When in doubt the rules say "emergency". A phrase stops counting only when it is negated
 * in one of the plain forms below, right next to it, and nothing else in the question matches:
 *
 *   English, before it, ending the clause: "no chest pain", "I am not breathless", "I did not faint"
 *   Indian languages, after it, ending the clause: "seene mein dard nahi hai", "நெஞ்சு வலி இல்லை",
 *   "நெஞ்சு வலிக்கல", "ಎದೆ ನೋವಿಲ್ಲ", "ఛాతీ నొప్పి లేదు", "বুকে ব্যথা নেই", "छातीत दुखत नाही"
 *
 * Never negated: thoughts of self-harm, and a phrase that already says "cannot" or "not stopping"
 * ("மூச்சு விட முடியல", "can't breathe", "blood won't stop"). "Chest pain not going away" and
 * "dard kam nahi ho raha" stay emergencies. A swollen calf or leg counts only together with breathlessness
 * (`clot_signs`); on its own it is a new symptom, which the intent rules send to her doctor.
 *
 * Words that also mean something ordinary are tied to their emergency sense: "much blood" needs a flowing
 * verb (so "high BP", రక్తపోటు / ರಕ್ತದೊತ್ತಡ / रक्तदाब, does not match), "மயக்க மருந்து" (anaesthesia) is
 * not fainting, "can't swallow the tablet" is not an allergy, "can't talk to the doctor" is not a stroke,
 * and "confused" counts about a person ("Amma is confused", "talking nonsense", "doesn't recognise us"),
 * not "I'm confused about my tablets".
 */

export type EmergencyMatch = {
  /** The most serious kind found: self-harm first (its reply adds Tele-MANAS), then the clot signs. */
  kind: EmergencyKind;
  /** Every kind found, not negated. */
  kinds: EmergencyKind[];
};

const PRIORITY: EmergencyKind[] = [
  "self_harm",
  "clot_signs",
  "chest_pain",
  "breathless",
  "stroke",
  "allergy",
  "bleeding",
  "fainting",
  "confusion",
  "fall",
];

const r = String.raw;

/**
 * A phrase that already says "cannot" or "not stopping" is never negated by what follows: "மூச்சு விட
 * முடிய" + "ல" is "I can't breathe", not "no breathlessness".
 */
const FIXED = new RegExp(
  [
    "नहीं|नही|नाही|না|নেই|ಲ್ಲ|ಆಗ|లేదు|లేక|లేను|లేవు|రావట|இல்ல|முடிய|மாட்ட|நிக்க|நிற்க|வரல|தெரிய",
    r`(?<![a-z])(?:cant|cannot|unable|not|wont|nahi|nahin|nhi|na)(?![a-z])`,
    "illa|ledu|levu|mudiya|nikkal|nirka|varala|theriya",
  ]
    .join("|")
    .normalize("NFKC"),
  "u",
);

/** Words that negate a phrase just before it (English). */
const EN_NEGATED_BEFORE = new RegExp(
  r`(?:^|\s)(?:no|not|without|never|no\s*more|no\s*longer\s*have|(?:dont|do\s*not|doesnt|does\s*not|didnt|did\s*not)\s*(?:have|feel|get)|didnt|did\s*not|(?:havent|have\s*not|hasnt|has\s*not)(?:\s*had)?|never\s*had)\s+(?:any\s+|a\s+|the\s+)?$`,
);
/** After an English negated phrase: nothing more in the clause, or a word such as "now". */
const EN_CLAUSE_END = new RegExp(
  r`^\S*\s*(?:(?:now|today|anymore|any\s*more|at\s*all)\s*)?(?:$|\||(?:and|but|or|so)(?:\s|$))`,
);

const NEGATORS = [
  "नहीं",
  "नही",
  "nahin",
  "nahi",
  "nhi",
  "nai",
  "नाहीये",
  "नाहीय",
  "नाही",
  "nahiye",
  "নেই",
  "নাই",
  "nei",
  "ಇಲ್ಲ",
  "ಆಗುತ್ತಿಲ್ಲ",
  "ಆಗ್ತಿಲ್ಲ",
  "ಆಗಿಲ್ಲ",
  "illa",
  "లేదు",
  "లేవు",
  "రావట్లేదు",
  r`రావడం\s*లేదు`,
  "ledu",
  "levu",
  "இல்லைங்க",
  "இல்லீங்க",
  "இல்லை",
  "இல்ல",
  "வரல",
  "வரவில்லை",
  "ஆகல",
  "illai",
].join("|");
/** Hindi and Hinglish: what may follow "nahi" ("nahi hai", "nahi ho raha"). */
const NEG_TAIL = [
  "है",
  "हैं",
  "था",
  "थी",
  r`हो\s*(?:रहा|रही|रहे)(?:\s*है)?`,
  r`होता(?:\s*है)?`,
  r`होती(?:\s*है)?`,
  "हुआ",
  "हुई",
  "hai",
  "he",
  "h",
  "tha",
  "thi",
  r`ho\s*(?:raha|rahi|rahe)(?:\s*hai)?`,
  r`hota(?:\s*hai)?`,
  r`hoti(?:\s*hai)?`,
  "hua",
  "hui",
].join("|");
/** Bengali and Marathi say the verb, then "not": "ব্যথা করছে না", "त्रास होत नाही". */
const VERB_THEN_NOT = r`(?:হচ্ছে|করছে|হয়|লাগছে|hochche|korche|hoy|lagche)\s+(?:না|na)|(?:होत|hot)\s+(?:नाही|nahi)`;
const FILLERS = [
  "to",
  "toh",
  "तो",
  "ab",
  "अब",
  "bilkul",
  "बिल्कुल",
  "बिलकुल",
  "आता",
  "ata",
  "এখন",
  "ekhon",
  "ಈಗ",
  "ega",
  "eega",
  "ఇప్పుడు",
  "ippudu",
  "இப்போ",
  "இப்ப",
  "இப்போது",
  "ippo",
  "ippa",
].join("|");
const CONJUNCTIONS = [
  "and",
  "but",
  "aur",
  "और",
  "lekin",
  "लेकिन",
  "par",
  "पर",
  "magar",
  "मगर",
  "पण",
  "pan",
  "आणि",
  "ani",
  "কিন্তু",
  "kintu",
  "এবং",
  "ebong",
  "ಆದರೆ",
  "aadare",
  "ಮತ್ತು",
  "mattu",
  "కానీ",
  "kaani",
  "మరియు",
  "mariyu",
  "ஆனா",
  "ஆனால்",
  "aana",
  "aanaa",
  "மற்றும்",
].join("|");

/** After a phrase in an Indian language: the rest of its word, a filler, a "not" that ends the clause. */
const NEGATED_AFTER = new RegExp(
  r`^\S*\s*(?:(?:${FILLERS})\s+)?(?:(?:${NEGATORS})(?:\s+(?:${NEG_TAIL}))?|${VERB_THEN_NOT})\s*(?:$|\||(?:${CONJUNCTIONS})(?:\s|$))`.normalize(
    "NFKC",
  ),
  "u",
);
/** "Not" joined to the verb: வலிக்கல, வலிக்கவில்லை, valikkala (Tamil); ನೋವಿಲ್ಲ, ನೋವಾಗುತ್ತಿಲ್ಲ (Kannada). */
const FUSED_NOT = new RegExp(
  [
    r`^(?:க்க|க)?(?:வில்லை|வில்ல|லை|ல)(?:\s|$|\|)`,
    r`^\S*?(?:ಿಲ್ಲ|ಇಲ್ಲ)(?:\s|$|\|)`,
    r`^(?:kk?)?(?:a?villai|alai|ala|ale)(?:\s|$|\|)`,
  ]
    .join("|")
    .normalize("NFKC"),
  "u",
);

type Rule = { kind: Listed; re: RegExp };

/** One pattern per phrase, so each hit names its phrase. */
const compile = (src: string, roman: boolean): RegExp =>
  phraseRe(roman ? [src] : [], roman ? [] : [src], "gu");

const RULES: Rule[] = (Object.keys(NATIVE) as Listed[]).flatMap((kind) => [
  ...NATIVE[kind].map((src) => ({ kind, re: compile(src, false) })),
  ...ROMAN[kind].map((src) => ({ kind, re: compile(src, true) })),
]);

const LEG_RULES: RegExp[] = LEG_SWELLING.map((src) => compile(src, /^\p{ASCII}*$/u.test(src)));

function negated(t: string, start: number, end: number, kind: Listed): boolean {
  if (kind === "self_harm") return false;
  if (FIXED.test(t.slice(start, end))) return false;
  const after = t.slice(end);
  const before = t.slice(0, start);
  const clause = before.slice(before.lastIndexOf("|") + 1);
  if (EN_NEGATED_BEFORE.test(clause) && EN_CLAUSE_END.test(after)) return true;
  return NEGATED_AFTER.test(after) || FUSED_NOT.test(after);
}

/** Every phrase found, with whether it was negated (for tests). */
export function emergencyHits(text: string): { kind: Listed; phrase: string; negated: boolean }[] {
  const t = normalizeForRules(text);
  if (!t) return [];
  const hits: { kind: Listed; phrase: string; negated: boolean }[] = [];
  for (const { kind, re } of RULES)
    for (const m of t.matchAll(re))
      hits.push({ kind, phrase: m[0], negated: negated(t, m.index, m.index + m[0].length, kind) });
  return hits;
}

/**
 * The emergency in a question, or null. Run it on her own words first; it may run again on an English
 * version of them (cloud speech or translation), which can only add an emergency, never remove one.
 */
export function detectEmergency(text: string): EmergencyMatch | null {
  const found = new Set<EmergencyKind>(emergencyHits(text).flatMap((h) => (h.negated ? [] : [h.kind])));
  if (found.has("breathless")) {
    const t = normalizeForRules(text);
    if (LEG_RULES.some((re) => t.search(re) >= 0)) found.add("clot_signs");
  }
  if (!found.size) return null;
  const kinds = PRIORITY.filter((k) => found.has(k));
  return { kind: kinds[0]!, kinds };
}
